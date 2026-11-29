import express from 'express';

const KEY = process.env.SERPAPI_KEY;
if (!KEY) {
  console.error('Falta SERPAPI_KEY. Copiá .env.example a .env y pegá tu clave.');
  process.exit(1);
}

const app = express();
app.use(express.json());
app.use(express.static('public'));

// Caché en memoria: repetir una búsqueda no gasta cupo (el plan gratis tiene 250/mes)
const cache = new Map();
const TTL = 60 * 60 * 1000;

// Único lugar que habla con el proveedor: si cambiás de API, tocás solo este archivo.
async function serp(params) {
  const id = JSON.stringify(params);
  const hit = cache.get(id);
  if (hit && Date.now() - hit.t < TTL) return hit.data;

  const url = new URL('https://serpapi.com/search.json');
  Object.entries({ ...params, hl: 'es', api_key: KEY }).forEach(([k, v]) => url.searchParams.set(k, v));
  const res = await fetch(url);
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.error) {
    if (/hasn't returned any results|no results/i.test(body.error || '')) return {};
    throw Object.assign(new Error(body.error || 'Error del proveedor de precios'), { status: res.ok ? 502 : res.status });
  }
  cache.set(id, { t: Date.now(), data: body });
  return body;
}

const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const isIata = s => /^[A-Z]{3}$/.test(s || '');
const CURRENCIES = ['USD', 'ARS', 'BRL', 'EUR'];
const safeUrl = u => (/^https:\/\//.test(u || '') ? u : '');

app.get('/api/quota', async (req, res) => {
  try {
    const r = await fetch('https://serpapi.com/account.json?api_key=' + encodeURIComponent(KEY));
    const d = await r.json();
    res.json({ left: d.total_searches_left ?? d.plan_searches_left ?? null });
  } catch (e) {
    res.json({ left: null });
  }
});

app.post('/api/flights/search', async (req, res) => {
  const { origin, destination, date, returnDate, adults = 1, cabin = '1', currency = 'USD' } = req.body || {};
  if (!isIata(origin) || !isIata(destination) || !isDay(date) || (returnDate && !isDay(returnDate)) || !CURRENCIES.includes(currency)) {
    return res.status(400).json({ error: 'Revisá origen, destino, fechas y moneda.' });
  }
  const params = {
    engine: 'google_flights',
    departure_id: origin,
    arrival_id: destination,
    outbound_date: date,
    type: returnDate ? 1 : 2,
    adults: Math.min(Math.max(Number(adults) || 1, 1), 9),
    travel_class: ['1', '2', '3', '4'].includes(String(cabin)) ? cabin : '1',
    currency
  };
  if (returnDate) params.return_date = returnDate;
  try {
    const d = await serp(params);
    const offers = [...(d.best_flights || []), ...(d.other_flights || [])]
      .filter(o => o.price && o.flights?.length)
      .map(o => ({
        price: o.price,
        minutes: o.total_duration,
        stops: o.flights.length - 1,
        legs: o.flights.map(f => ({
          from: f.departure_airport?.id, to: f.arrival_airport?.id,
          dep: f.departure_airport?.time, arr: f.arrival_airport?.time,
          airline: f.airline, number: f.flight_number
        }))
      }))
      .sort((a, b) => a.price - b.price)
      .slice(0, 25);
    const pi = d.price_insights;
    res.json({
      currency,
      roundTrip: Boolean(returnDate),
      url: safeUrl(d.search_metadata?.google_flights_url),
      insights: pi ? { level: pi.price_level, range: pi.typical_price_range } : null,
      offers
    });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
});

app.post('/api/stays/search', async (req, res) => {
  const { q, checkIn, checkOut, adults = 2, currency = 'USD' } = req.body || {};
  if (!q?.trim() || !isDay(checkIn) || !isDay(checkOut) || checkOut <= checkIn || !CURRENCIES.includes(currency)) {
    return res.status(400).json({ error: 'Revisá el destino y las fechas (el check-out va después del check-in).' });
  }
  try {
    const d = await serp({
      engine: 'google_hotels',
      q: q.trim(),
      check_in_date: checkIn,
      check_out_date: checkOut,
      adults: Math.min(Math.max(Number(adults) || 2, 1), 9),
      currency
    });
    console.log(
      JSON.stringify(
        d.properties?.slice(0, 2).map(p => ({
          name: p.name,
          thumbnail: p.thumbnail,
          images: p.images
      })),
      null,
      2
  )
);
    const hotels = (d.properties || [])
      .map(p => ({
        name: p.name,
        image: safeUrl(
          p.images?.[0]?.thumbnail ||
          p.images?.[0]?.original_image
        ),
        rating: p.overall_rating,
        reviews: p.reviews,
        stars: p.hotel_class,
        night: p.rate_per_night?.extracted_lowest ?? null,
        total: p.total_rate?.extracted_lowest ?? null,
        link: safeUrl(p.link)
      }))
      .filter(h => h.name && (h.total || h.night))
      .sort((a, b) => (a.total ?? a.night) - (b.total ?? b.night))
      .slice(0, 25);
    res.json({ currency, hotels });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`Tracker en http://localhost:${port}`));
