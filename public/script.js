
const KEY = 'brasil-tracker-v1';
const CUR = ['USD', 'BRL', 'ARS', 'EUR'];
const STATUS = ['reservado', 'pendiente', 'cancelado'];
const SCHEMA = {
  flights: {
    title: 'vuelo',
    fields: [
      ['airline', 'Aerolínea', 'text'], ['number', 'N.º de vuelo', 'text'],
      ['from', 'Origen', 'text'], ['to', 'Destino', 'text'],
      ['dep', 'Salida', 'datetime-local'], ['arr', 'Llegada', 'datetime-local'],
      ['code', 'Código de reserva', 'text'], ['price', 'Precio', 'number'],
      ['cur', 'Moneda', 'cur'], ['status', 'Estado', 'status']
    ]
  },
  stays: {
    title: 'alojamiento',
    fields: [
      ['name', 'Nombre', 'text'], ['city', 'Ciudad', 'text'],
      ['in', 'Check-in', 'date'], ['out', 'Check-out', 'date'],
      ['code', 'Código de reserva', 'text'], ['price', 'Precio total', 'number'],
      ['cur', 'Moneda', 'cur'], ['status', 'Estado', 'status'],
      ['url', 'Enlace de la reserva', 'url']
    ]
  }
};

let db = load();
let tab = 'home';

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || { flights: [], stays: [] }; }
  catch (e) { return { flights: [], stays: [] }; }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { console.warn(e); }
}


const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n, c) => (n === '' || n == null) ? '—' : new Intl.NumberFormat('es-AR', { style: 'currency', currency: c || 'USD' }).format(n);
const fmtDT = s => s ? new Date(s).toLocaleString('es-AR', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
const fmtD = s => s ? new Date(s + 'T00:00').toLocaleDateString('es-AR', { dateStyle: 'medium' }) : '—';
const nights = s => Math.round((new Date(s.out) - new Date(s.in)) / 864e5);
const active = list => list.filter(x => x.status !== 'cancelado');

function renderCount() {
  const next = active(db.flights).filter(f => f.dep && new Date(f.dep) > new Date())
    .sort((a, b) => new Date(a.dep) - new Date(b.dep))[0];
  $('#count').innerHTML = next
    ? `<b>${Math.ceil((new Date(next.dep) - new Date()) / 864e5)}</b><span>días para el próximo vuelo</span>`
    : `<span>Cargá tu primer vuelo para ver la cuenta regresiva</span>`;
}

function renderFlights() {
  const list = [...db.flights].sort((a, b) => (a.dep || '').localeCompare(b.dep || ''));
  return list.map(f => `
    <article class="item ${esc(f.status)}">
      <div>
        <h3>${esc(f.from)} → ${esc(f.to)}<span class="pill">${esc(f.status)}</span></h3>
        <div class="meta">${esc(f.airline)} ${esc(f.number)}</div>
        <div class="meta">Sale ${fmtDT(f.dep)} · Llega ${fmtDT(f.arr)}</div>
        ${f.code ? `<div class="meta">Reserva: ${esc(f.code)}</div>` : ''}
      </div>
      <div class="price">${money(f.price, f.cur)}</div>
      <div class="acts">
        <button class="btn small" data-edit="flights" data-id="${f.id}">Editar</button>
        <button class="btn small" data-del="flights" data-id="${f.id}">Eliminar</button>
      </div>
    </article>`).join('');
}

function renderStays() {
  const list = [...db.stays].sort((a, b) => (a.in || '').localeCompare(b.in || ''));
  return list.map(s => `
    <article class="item ${esc(s.status)}">
      <div>
        <h3>${esc(s.name)}<span class="pill">${esc(s.status)}</span></h3>
        <div class="meta">${esc(s.city)}</div>
        <div class="meta">${fmtD(s.in)} al ${fmtD(s.out)} · ${s.in && s.out ? nights(s) + ' noches' : ''}</div>
        ${s.code ? `<div class="meta">Reserva: ${esc(s.code)}</div>` : ''}
        ${/^https?:\/\//.test(s.url || '') ? `<div class="meta"><a href="${esc(s.url)}" target="_blank" rel="noopener">Ver reserva</a></div>` : ''}
      </div>
      <div class="price">${money(s.price, s.cur)}</div>
      <div class="acts">
        <button class="btn small" data-edit="stays" data-id="${s.id}">Editar</button>
        <button class="btn small" data-del="stays" data-id="${s.id}">Eliminar</button>
      </div>
    </article>`).join('');
}

function renderSummary() {
  const totals = {};
  [...active(db.flights), ...active(db.stays)].forEach(x => {
    if (x.price === '' || x.price == null) return;
    const t = totals[x.cur] ||= { reservado: 0, pendiente: 0 };
    t[x.status] += Number(x.price);
  });
  const totalsHtml = Object.keys(totals).length
    ? Object.entries(totals).map(([c, t]) =>
        `<p>${money(t.reservado, c)} reservado · ${money(t.pendiente, c)} pendiente</p>`).join('')
    : '<p class="meta">Todavía no cargaste precios.</p>';

  const stays = active(db.stays).filter(s => s.in && s.out).sort((a, b) => a.in.localeCompare(b.in));
  const alerts = [];
  for (let i = 1; i < stays.length; i++) {
    const gap = Math.round((new Date(stays[i].in) - new Date(stays[i - 1].out)) / 864e5);
    if (gap > 0) alerts.push(`Faltan ${gap} noche(s) entre ${esc(stays[i - 1].name)} y ${esc(stays[i].name)}.`);
    if (gap < 0) alerts.push(`${esc(stays[i - 1].name)} y ${esc(stays[i].name)} se superponen ${-gap} noche(s).`);
  }
  const totalNights = stays.reduce((n, s) => n + nights(s), 0);

  const events = [
    ...active(db.flights).filter(f => f.dep).map(f => ({ d: f.dep, t: `Vuelo ${f.from} → ${f.to}` })),
    ...stays.map(s => ({ d: s.in + 'T00:00', t: `Check-in en ${s.name}` }))
  ].filter(e => new Date(e.d) > new Date()).sort((a, b) => a.d.localeCompare(b.d)).slice(0, 5);

  return `
    <div class="card"><h2>Gastos</h2>${totalsHtml}</div>
    <div class="card"><h2>Alojamiento</h2>
      <p>${totalNights} noches cubiertas en ${stays.length} reserva(s).</p>
      ${alerts.map(a => `<p class="alert">${a}</p>`).join('') || (stays.length > 1 ? '<p class="meta">Sin huecos ni superposiciones.</p>' : '')}
    </div>
    <div class="card"><h2>Próximos eventos</h2>
      ${events.map(e => `<p>${fmtDT(e.d)} — ${esc(e.t)}</p>`).join('') || '<p class="meta">No hay eventos futuros cargados.</p>'}
    </div>`;
}


function render() {
  renderCount();

  document.querySelectorAll('nav button').forEach(b =>
    b.setAttribute('aria-selected', b.dataset.tab === tab)
  );

  const searching = tab === 'search' || tab === 'searchStays';

  $('#search').hidden = tab !== 'search';
  $('#searchStays').hidden = tab !== 'searchStays';
  $('#view').hidden = searching;

  if (searching) return;

  let html;

  if (tab === 'home') {
  const welcome = document.querySelector('.welcome').cloneNode(true);
  welcome.hidden = false;
  html = welcome.outerHTML;


  } else if (tab === 'summary') {
    html = renderSummary();

  } else {
    const body = tab === 'flights' ? renderFlights() : renderStays();

    html = `<div class="bar"><span class="meta">${db[tab].length} cargado(s)</span>
      <button class="btn primary" data-add="${tab}">Agregar ${SCHEMA[tab].title}</button></div>
      ${body || `<div class="empty">Todavía no hay ${tab === 'flights' ? 'vuelos' : 'alojamientos'}. Agregá el primero.</div>`}`;
  }

  $('#view').innerHTML = html;
}


function openForm(kind, id) {
  const item = id ? db[kind].find(x => x.id === id) : { cur: 'USD', status: 'reservado' };
  const inputs = SCHEMA[kind].fields.map(([k, label, type]) => {
    const v = esc(item[k] ?? '');
    if (type === 'cur') return `<label>${label}<select name="${k}">${CUR.map(c => `<option ${c === item[k] ? 'selected' : ''}>${c}</option>`).join('')}</select></label>`;
    if (type === 'status') return `<label>${label}<select name="${k}">${STATUS.map(c => `<option ${c === item[k] ? 'selected' : ''}>${c}</option>`).join('')}</select></label>`;
    const extra = type === 'number' ? ' step="0.01" min="0"' : '';
    return `<label>${label}<input name="${k}" type="${type}" value="${v}"${extra}></label>`;
  }).join('');
  $('#form').innerHTML = `<h2 style="margin-top:0">${id ? 'Editar' : 'Agregar'} ${SCHEMA[kind].title}</h2>${inputs}
    <div class="row"><button class="btn" value="cancel" formnovalidate>Cancelar</button>
    <button class="btn primary" value="ok">Guardar</button></div>`;
  $('#form').dataset.kind = kind;
  $('#form').dataset.id = id || '';
  $('#dlg').showModal();
}

$('#form').addEventListener('submit', e => {
  if (e.submitter?.value !== 'ok') return;
  const kind = e.target.dataset.kind, id = e.target.dataset.id;
  const data = Object.fromEntries(new FormData(e.target));
  if (data.price !== undefined && data.price !== '') data.price = Number(data.price);
  if (id) {
    const i = db[kind].findIndex(x => x.id === id);
    db[kind][i] = { ...db[kind][i], ...data };
  } else {
    db[kind].push({ id: crypto.randomUUID(), ...data });
  }
  save(); render();
});


document.addEventListener('click', e => {
  const t = e.target.closest('button');
  if (!t) return;

  // Navegación entre pestañas
  if (t.dataset.tab) {
    tab = t.dataset.tab;
    render();
  }

  // Botón Planificar mi viaje
  else if (t.id === 'startPlanning') {
    tab = 'search';
    render();
  }

  // Guardar ofertas de vuelos
  else if (t.dataset.save !== undefined) {
    saveOffer(Number(t.dataset.save));
  }

  // Guardar ofertas de alojamiento
  else if (t.dataset.saveStay !== undefined) {
    saveStay(Number(t.dataset.saveStay));
  }

  // Agregar registros
  else if (t.dataset.add) {
    openForm(t.dataset.add);
  }

  // Editar registros
  else if (t.dataset.edit) {
    openForm(t.dataset.edit, t.dataset.id);
  }

  // Eliminar registros
  else if (t.dataset.del && confirm('¿Eliminar este registro?')) {
    db[t.dataset.del] = db[t.dataset.del].filter(x => x.id !== t.dataset.id);
    save();
    render();
  }
});


// ---------- Comparador de precios (vía backend) ----------
let offers = [], hotels = [], lastFlight = {}, lastStay = {};
const fT = s => new Date(String(s).replace(' ', 'T')).toLocaleString('es-AR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const fDur = m => m ? `${Math.floor(m / 60)} h ${m % 60} min` : '';
const LEVEL = { low: 'bajos', typical: 'normales', high: 'altos' };

async function post(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'No se pudo completar la búsqueda.');
  return data;
}

async function updateQuota() {
  try {
    const d = await (await fetch('/api/quota')).json();
    document.querySelectorAll('.quota').forEach(el => {
      el.textContent = d.left != null ? `Te quedan ${d.left} búsquedas este mes` : '';
    });
  } catch (e) { /* sin dato de cupo */ }
}

function wire(formSel, outSel, endpoint, prepare, show) {
  const form = $(formSel);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = form.querySelector('.primary');
    btn.disabled = true;
    $(outSel).innerHTML = '<div class="empty">Buscando…</div>';
    try {
      const f = prepare(Object.fromEntries(new FormData(form)));
      show(await post(endpoint, f), f);
    } catch (err) {
      $(outSel).innerHTML = `<div class="empty">${esc(err.message)}</div>`;
    } finally {
      btn.disabled = false;
      updateQuota();
    }
  });
}

wire('#searchForm', '#results', '/api/flights/search',
  f => {
    f.origin = f.origin.trim().toUpperCase();
    f.destination = f.destination.trim().toUpperCase();
    if (!f.returnDate) delete f.returnDate;
    return f;
  },
  (data, f) => { lastFlight = f; showFlights(data); });

wire('#staysForm', '#staysResults', '/api/stays/search',
  f => f,
  (data, f) => { lastStay = f; showStays(data); });

function showFlights(data) {
  offers = data.offers;
  if (!offers.length) {
    $('#results').innerHTML = '<div class="empty">No hay precios para esa búsqueda. Probá con otras fechas o aeropuertos.</div>';
    return;
  }
  const ins = data.insights;
  const insight = ins && ins.level
    ? `<p class="meta">Según Google, los precios de esta ruta están ${LEVEL[ins.level] || esc(ins.level)}${ins.range ? ` (rango habitual: ${money(ins.range[0], data.currency)} a ${money(ins.range[1], data.currency)})` : ''}.</p>` : '';
  const trip = data.roundTrip ? '<p class="meta">El precio es por ida y vuelta, por pasajero. Se listan las opciones de ida.</p>' : '';
  const gf = data.url ? `<p class="meta"><a href="${esc(data.url)}" target="_blank" rel="noopener">Ver esta búsqueda en Google Flights</a></p>` : '';
  $('#results').innerHTML = insight + trip + gf + offers.map((o, i) => `
    <article class="item">
      <div>
        <h3>${esc([...new Set(o.legs.map(l => l.airline))].join(' + '))}</h3>
        <div class="meta">${fDur(o.minutes)} · ${o.stops ? o.stops + ' escala(s)' : 'directo'}</div>
        ${o.legs.map(l => `<div class="leg">${esc(l.from)} → ${esc(l.to)} · ${fT(l.dep)} a ${fT(l.arr)} <span class="meta">${esc(l.number || '')}</span></div>`).join('')}
      </div>
      <div class="price">${money(o.price, data.currency)}</div>
      <div class="acts"><button class="btn small" data-save="${i}">Guardar en mi viaje</button></div>
    </article>`).join('');
  offers.currency = data.currency;
}

function showStays(data) {
  hotels = data.hotels;
  hotels.currency = data.currency;

  if (!hotels.length) {
    $('#staysResults').innerHTML =
      '<div class="empty">No hay precios para esa búsqueda. Probá con otras fechas o destino.</div>';
    return;
  }

  $('#staysResults').innerHTML = hotels.map((h, i) => `
    <article class="item stay-item">

      <div class="stay-photo-wrap">
        ${h.image
          ? `<img class="stay-photo"
                 src="${esc(h.image)}"
                 alt="Fotografía de ${esc(h.name)}"
                 loading="lazy">`
          : `<div class="stay-no-photo">Imagen no disponible</div>`
        }
      </div>

      <div>
        <h3>${esc(h.name)}</h3>
        <div class="meta">
          ${h.rating ? '★ ' + esc(h.rating) : ''}
          ${h.reviews ? ` (${esc(h.reviews)} opiniones)` : ''}
          ${h.stars ? ' · ' + esc(h.stars) : ''}
        </div>

        ${h.link
          ? `<div class="meta">
               <a href="${esc(h.link)}" target="_blank" rel="noopener">Ver sitio</a>
             </div>`
          : ''}
      </div>

      <div class="price">
        ${money(h.total ?? h.night, data.currency)}
        <div class="meta">
          ${h.total && h.night
            ? money(h.night, data.currency) + ' por noche'
            : (h.total ? 'total' : 'por noche')}
        </div>
      </div>

      <div class="acts">
        <button class="btn small" data-save-stay="${i}">
          Guardar en mi viaje
        </button>
      </div>

    </article>
  `).join('');
}

// Guarda la opción como "pendiente" para seguirla en tu lista
function saveOffer(i) {
  const o = offers[i];
  if (!o) return;
  const first = o.legs[0], last = o.legs[o.legs.length - 1];
  db.flights.push({
    id: crypto.randomUUID(),
    airline: first.airline,
    number: first.number || '',
    from: first.from, to: last.to,
    dep: String(first.dep).replace(' ', 'T').slice(0, 16),
    arr: String(last.arr).replace(' ', 'T').slice(0, 16),
    code: '',
    price: o.price,
    cur: offers.currency,
    status: 'pendiente'
  });
  save();
  tab = 'flights';
  render();
}

function saveStay(i) {
  const h = hotels[i];
  if (!h) return;
  db.stays.push({
    id: crypto.randomUUID(),
    name: h.name,
    city: lastStay.q,
    in: lastStay.checkIn, out: lastStay.checkOut,
    code: '',
    price: h.total ?? '',
    cur: hotels.currency,
    status: 'pendiente',
    url: h.link || ''
  });
  save();
  tab = 'stays';
  render();
}

updateQuota();

$('#export').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' }));
  a.download = 'viaje-brasil.json';
  a.click();
};
$('#import').onclick = () => $('#file').click();
$('#file').onchange = async e => {
  try {
    const data = JSON.parse(await e.target.files[0].text());
    if (!Array.isArray(data.flights) || !Array.isArray(data.stays)) throw new Error();
    db = data; save(); render();
  } catch (err) { alert('El archivo no tiene el formato esperado.'); }
  e.target.value = '';
};

render(); 
