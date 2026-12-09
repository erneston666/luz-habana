import { drawMap, contains, drawSolar } from './charts.js';

const dom = id => document.getElementById(id);
const DAY = 86400000;
const HOUR = 3600000;
const timezone = 'America/Havana';
const words = { on: 'Hay luz', off: 'No hay luz', unknown: 'Sin confirmación' };
const telegram = 'https://t.me/EmpresaElectricaDeLaHabana/';
const formatDate = new Intl.DateTimeFormat('es-CU', { timeZone: timezone, dateStyle: 'medium', timeStyle: 'short' });
const formatTime = new Intl.DateTimeFormat('es-CU', { timeZone: timezone, hour: 'numeric', minute: '2-digit' });
const formatDay = new Intl.DateTimeFormat('es-CU', { timeZone: timezone, weekday: 'short', day: 'numeric' });
const localClock = new Intl.DateTimeFormat('en-CA', {
  timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
const decimal = new Intl.NumberFormat('es-CU', { maximumFractionDigits: 1 });
const normalize = text => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem('luz-habana:' + key)) ?? fallback; }
  catch { return fallback; }
}

function save(key, data) {
  try { localStorage.setItem('luz-habana:' + key, JSON.stringify(data)); }
  catch { /* The current page still works when storage is full or unavailable. */ }
}

function element(tag, text, classname) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (classname) node.className = classname;
  return node;
}

function external(href, text) {
  const node = element('a', text);
  node.href = href;
  node.target = '_blank';
  node.rel = 'noopener';
  return node;
}

function postLink(id, text) {
  return Number.isInteger(id) ? external(telegram + id, text) : element('span', text);
}

let snapshot = read('feed-v1', null);
let favorite = read('favorites', {});
let selected = read('selected', null);
let week = false;
let catalog = [];
let catalogLoading;
let refreshLoading = false;
let feedStatus = snapshot ? 'saved' : 'loading';
let mapHit = null;
let marker = null;
let mapSelected = null;
let forecast = null;
let solarLoading = false;
const inputs = read('solar-setup', [4, 500]);
dom('panel-count').value = inputs[0];
dom('panel-watts').value = inputs[1];

function record(code) {
  return catalog.find(item => item.code === code);
}

function events(code) {
  const series = snapshot?.series || {};
  if (Object.hasOwn(series, code)) return series[code];
  const aliases = record(code)?.aliases || [];
  return aliases.map(alias => Object.hasOwn(series, alias) ? series[alias] : []).sort((a, b) => (b.at(-1)?.seen || 0) - (a.at(-1)?.seen || 0))[0] || [];
}

function codeOnScreen() {
  return selected || 'L317';
}

function statusOf(code) {
  return events(code).at(-1)?.state || 'unknown';
}

function timeSpan(ms) {
  const minutes = Math.max(0, Math.round(ms / 60000));
  const hours = Math.floor(minutes / 60);
  return [hours ? hours + ' h' : '', minutes % 60 || !hours ? minutes % 60 + ' min' : ''].filter(Boolean).join(' ');
}

function select(code) {
  selected = code;
  save('selected', code);
  renderSummary();
}

function feedText() {
  const note = dom('feed-note');
  const recent = snapshot?.fresh && Date.now() - snapshot.coverage.to < 30 * 60000;
  note.dataset.live = String(recent && feedStatus === 'ready');
  if (!snapshot) {
    note.textContent = feedStatus === 'loading' ? 'Consultando avisos de la Empresa Eléctrica…' : 'No se pudo consultar la fuente. Toca Actualizar para volver a intentar.';
    return;
  }
  const last = formatDate.format(snapshot.coverage.to);
  if (feedStatus === 'saved' || snapshot.stale) note.textContent = 'Datos guardados · ' + last;
  else if (!recent) note.textContent = 'Fuente sin actualizar · última cobertura ' + last;
  else note.textContent = 'Avisos consultados · ' + formatTime.format(snapshot.checked) + ' · hora de La Habana';
}

function intervalList(data, start, end) {
  const result = [];
  let state = 'unknown';
  let cursor = start;
  const limit = Math.min(snapshot?.coverage.to || start, end);
  for (const event of data) {
    if (event.at < start) state = event.state;
    else if (event.at < limit) {
      if (event.at > cursor) result.push({ from: cursor, to: event.at, state });
      state = event.state;
      cursor = event.at;
    } else break;
  }
  if (limit > cursor) {
    result.push({ from: cursor, to: limit, state });
    cursor = limit;
  }
  if (cursor < end) result.push({ from: cursor, to: end, state: 'unknown' });
  return result;
}

function localEpoch(time) {
  const parts = Object.fromEntries(localClock.formatToParts(time).map(part => [part.type, Number(part.value)]));
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
}

function midnight(time, offsetDays) {
  const day = Math.floor(localEpoch(time) / DAY) * DAY + offsetDays * DAY;
  const adjusted = day - (localEpoch(day) - day);
  return day - (localEpoch(adjusted) - adjusted);
}

function renderHistory(data) {
  const now = Date.now();
  const dates = week ? Array.from({ length: 7 }, (_, index) => {
    const day = -index;
    return [midnight(now, day), midnight(now, day + 1)];
  }) : [[now - DAY, now]];
  const totals = { on: 0, off: 0, unknown: 0 };
  const rows = dates.map(([start, end]) => {
    const row = element('div', '', 'history-row' + (week ? '' : ' single'));
    if (week) row.append(element('span', start === dates[0][0] ? 'Hoy' : formatDay.format(start)));
    const portions = intervalList(data, start, end);
    const track = element('div', '', 'track');
    track.setAttribute('role', 'img');
    track.setAttribute('aria-label', portions.map(({ from, to, state }) => words[state] + ' ' + formatTime.format(from) + ' a ' + formatTime.format(to)).join(', '));
    for (const { from, to, state } of portions) {
      const span = element('span', '', state);
      span.style.flexBasis = (to - from) / (end - start) * 100 + '%';
      span.title = words[state] + ' · ' + formatTime.format(from) + ' – ' + formatTime.format(to);
      track.append(span);
      totals[state] += Math.max(0, Math.min(now, to) - from);
    }
    row.append(track);
    if (!week) {
      const hours = element('div', '', 'hours');
      hours.append(element('span', formatTime.format(start)), element('span', formatTime.format(start + 12 * HOUR)), element('span', 'Ahora'));
      row.append(hours);
    }
    return row;
  });
  dom('timeline').replaceChildren(...rows);
  const duration = dom('duration');
  duration.hidden = !snapshot;
  duration.replaceChildren(...[['on','Con luz'],['off','Sin luz'],['unknown','Sin datos']].map(([state, label]) => {
    const block = element('span', label + ' ');
    block.append(element('strong', timeSpan(totals[state])));
    return block;
  }));
}

function resultRow(code, title, detail, action) {
  const item = element('li');
  const button = element('button', '', 'row-button');
  button.type = 'button';
  button.addEventListener('click', action);
  const state = statusOf(code);
  const text = element('span');
  text.append(element('strong', title));
  if (detail) text.append(element('small', detail));
  button.append(element('span', '', 'status-dot ' + state), text, element('span', words[state], 'row-state'));
  item.append(button);
  return item;
}

function openSummary(code) {
  select(code);
  if (location.hash !== '#resumen') location.hash = 'resumen';
  window.scrollTo({ top: 0 });
}

function renderAdvisories(code) {
  const found = [];
  const transfer = snapshot?.transfers.find(item => item.code === code);
  if (transfer) found.push(postLink(transfer.post, (transfer.part ? 'Traspaso parcial a ' : 'Traspaso a ') + transfer.to.join(', ')));
  const fault = snapshot?.faults.find(item => item.code === code);
  if (fault) found.push(postLink(fault.post, [fault.what, fault.where].filter(Boolean).join(' · ')));
  const trip = snapshot?.trips.find(item => item.code === code);
  if (trip) found.push(postLink(trip.post, 'Disparos recientes · ' + trip.count));
  const next = snapshot?.daf.find(item => item.to > Date.now() && item.codes?.includes(code));
  if (next) found.push(postLink(next.post, 'Plan DAF · grupo ' + next.group + ' · ' + formatDay.format(next.from) + ' a ' + formatDay.format(next.to - 1)));
  dom('advisories').hidden = !found.length;
  dom('advisories').replaceChildren(...found);
}

function renderSummary() {
  const code = codeOnScreen();
  const meta = record(code);
  const data = events(code);
  const latest = data.at(-1);
  const state = latest?.state || 'unknown';
  dom('status-card').dataset.state = state;
  dom('state-title').textContent = feedStatus === 'loading' && !snapshot ? 'Consultando…' : words[state];
  dom('state-time').textContent = latest ?
    (state === 'unknown' ? 'Último aviso · ' : 'Desde ') + formatDate.format(latest.at) :
    (feedStatus === 'loading' && !snapshot ? '' : 'Sin avisos recientes para este circuito');
  dom('circuit-label').textContent = favorite[code] || (selected ? 'Último estado reportado' : 'Circuito de ejemplo');
  dom('circuit-code').textContent = code;
  dom('circuit-town').textContent = meta?.towns.join(' · ') || '';
  dom('circuit-description').textContent = meta?.description || '';
  dom('circuit-description').hidden = !meta?.description;

  const star = dom('favorite');
  const saved = Object.hasOwn(favorite, code);
  star.setAttribute('aria-pressed', String(saved));
  star.replaceChildren(element('span', saved ? '★' : '☆'), document.createTextNode(saved ? ' Guardado' : ' Guardar'));
  const link = dom('latest-source');
  link.hidden = !latest?.post;
  if (latest?.post) link.href = telegram + latest.post;
  renderAdvisories(code);
  renderHistory(data);

  dom('favorites-empty').hidden = Object.keys(favorite).length > 0;
  dom('favorites').replaceChildren(...Object.entries(favorite).map(([item, name]) =>
    resultRow(item, name || item, name ? item : record(item)?.towns.join(' · '), () => openSummary(item))));
  const notices = data.slice(-6).reverse().map(event => {
    const item = element('li');
    const a = postLink(event.post, '');
    const info = element('span');
    info.append(element('strong', words[event.state]), element('small', formatDate.format(event.seen) + (event.why ? ' · ' + event.why : '')));
    a.append(element('span', '', 'status-dot ' + event.state), info);
    item.append(a);
    return item;
  });
  dom('notices-empty').hidden = notices.length > 0;
  dom('notices').replaceChildren(...notices);
}

async function json(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return response.json();
}

async function refresh() {
  if (refreshLoading) return;
  refreshLoading = true;
  dom('refresh').disabled = true;
  try {
    const data = await json('/api/avisos');
    if (!data.series || !Number.isFinite(data.coverage?.to)) throw new Error('Avisos inválidos');
    snapshot = data;
    if (!data.stale) save('feed-v1', snapshot);
    feedStatus = 'ready';
  } catch {
    feedStatus = snapshot ? 'saved' : 'error';
  } finally {
    refreshLoading = false;
    dom('refresh').disabled = false;
    feedText();
    renderSummary();
    if (!dom('mapa').hidden) renderMap();
  }
}

async function loadCatalog() {
  if (catalog.length) return;
  if (!catalogLoading) {
    catalogLoading = json('/api/circuitos').then(data => {
      catalog = data.features.sort((a, b) => a.code.localeCompare(b.code, 'es-CU', { numeric:true }));
      const towns = [...new Set(catalog.flatMap(item => item.towns))].sort((a, b) => a.localeCompare(b, 'es-CU'));
      dom('municipality').append(...towns.map(town => new Option(town, town)));
      renderSummary();
    }).catch(() => {}).finally(() => { catalogLoading = null; });
  }
  return catalogLoading;
}

function search() {
  const query = normalize(dom('search-input').value);
  const source = catalog.length ? catalog : Object.keys(snapshot?.series || {}).sort().map(code => ({ code, towns: [], aliases: [], description: '' }));
  const matches = source.flatMap(item => {
    const code = normalize(item.code);
    if (!query) return [{ score: 0, item }];
    const terms = query.split(/\s+/);
    const text = normalize([item.code, ...item.towns, ...item.aliases, item.description].join(' '));
    if (code === query) return [{ score: 0, item }];
    if (code.startsWith(query)) return [{ score: 1, item }];
    if (terms.every(term => text.includes(term))) return [{ score: 2, item }];
    return [];
  }).sort((a, b) => a.score - b.score);
  dom('search-note').textContent = !source.length ? 'Consultando circuitos…' :
    !matches.length ? 'No encontramos coincidencias.' : matches.length > 24 ? 'Escribe más para acotar los resultados.' : '';
  dom('results').replaceChildren(...matches.slice(0,24).map(({ item }) => {
    const info = [item.towns.join(' · '), item.description].filter(Boolean).join(' · ');
    return resultRow(item.code, item.code, info, () => {
      dom('search-dialog').close();
      openSummary(item.code);
    });
  }));
}

function renderMap() {
  const filter = dom('municipality').value;
  const codes = catalog.filter(item => !filter || item.towns.includes(filter));
  const list = dom('map-list');
  list.replaceChildren(...codes.map(item => resultRow(item.code, item.code, item.towns.join(' · '), () => openSummary(item.code))));
  const detail = dom('map-selection');
  detail.hidden = !mapSelected;
  if (mapSelected) {
    const node = resultRow(mapSelected, 'Ver circuito ' + mapSelected, record(mapSelected)?.towns.join(' · '), () => openSummary(mapSelected)).firstChild;
    detail.replaceChildren(node);
  }
  dom('map-message').textContent = !catalog.length ?
    (catalogLoading ? 'Cargando mapa de circuitos…' : 'No se pudo cargar el catálogo. Toca Actualizar para intentarlo de nuevo.') : '';
  mapHit = drawMap(dom('map'), codes, statusOf, mapSelected || codeOnScreen(), marker, Boolean(filter));
}

const resize = new ResizeObserver(() => {
  if (!dom('mapa').hidden) redrawMap();
  if (!dom('solar').hidden && forecast) drawSolar(dom('solar-chart'), Object.values(forecast.days));
});

function redrawMap() {
  const filter = dom('municipality').value;
  const codes = catalog.filter(item => !filter || item.towns.includes(filter));
  mapHit = drawMap(dom('map'), codes, statusOf, mapSelected || codeOnScreen(), marker, Boolean(filter));
}
resize.observe(dom('map'));
resize.observe(dom('solar-chart'));

function renderSolar() {
  const months = Object.entries(forecast?.days || {});
  dom('solar-status').textContent = forecast ? (forecast.stale ? 'Pronóstico guardado · ' + formatDate.format(forecast.checked) : 'Estimación para La Habana') : 'No se pudo consultar el pronóstico.';
  const count = dom('panel-count');
  const watts = dom('panel-watts');
  const configured = count.validity.valid && watts.validity.valid;
  if (configured) save('solar-setup', [count.valueAsNumber, watts.valueAsNumber]);
  dom('solar-days').replaceChildren(...months.map(([, values], index) => {
    const sun = values.filter(Number.isFinite).reduce((total, value) => total + value, 0) / 1000;
    const output = sun * 0.8 * count.valueAsNumber * watts.valueAsNumber / 1000;
    const card = element('div','', 'solar-day');
    card.append(element('span', index ? 'Mañana' : 'Hoy'), element('strong', decimal.format(sun) + ' kWh/m²'));
    if (configured) card.append(element('small', '≈ ' + decimal.format(output) + ' kWh con tus paneles'));
    return card;
  }));
  drawSolar(dom('solar-chart'), months.map(([, values]) => values));
}

async function loadSolar(force = false) {
  if (solarLoading || (forecast && !force && Date.now() - forecast.checked < 30 * 60000)) return;
  solarLoading = true;
  try { forecast = await json('/api/solar'); }
  catch { if (forecast) forecast.stale = true; }
  finally { solarLoading = false; renderSolar(); }
}

function changeTab() {
  const tab = location.hash.slice(1);
  const active = ['resumen','mapa','solar'].includes(tab) ? tab : 'resumen';
  for (const panel of document.querySelectorAll('[data-view]')) panel.hidden = panel.dataset.view !== active;
  for (const anchor of document.querySelectorAll('[data-tab]')) {
    if (anchor.dataset.tab === active) anchor.setAttribute('aria-current','page');
    else anchor.removeAttribute('aria-current');
  }
  if (active === 'mapa') {
    const loading = loadCatalog();
    renderMap();
    loading.then(renderMap);
  }
  if (active === 'solar') loadSolar();
  window.scrollTo({ top: 0 });
}

dom('map').addEventListener('click', event => {
  if (!mapHit) return;
  const bounds = event.currentTarget.getBoundingClientRect();
  const hit = mapHit(event.clientX - bounds.left, event.clientY - bounds.top);
  if (hit) {
    mapSelected = hit.code;
    renderMap();
  }
});
dom('municipality').addEventListener('change', () => { mapSelected = null; renderMap(); });
dom('locate').addEventListener('click', async () => {
  await loadCatalog();
  const none = 'No pudimos obtener tu ubicación. Puedes buscar tu dirección o elegir un municipio.';
  if (!navigator.geolocation || !catalog.length) {
    dom('map-message').textContent = none;
    return;
  }
  dom('locate').disabled = true;
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    marker = [coords.longitude, coords.latitude];
    const match = catalog.find(item => contains(item.shape, marker));
    if (match) {
      dom('municipality').value = match.towns[0] || '';
      mapSelected = match.code;
    } else {
      dom('municipality').value = '';
      mapSelected = null;
    }
    renderMap();
    dom('map-message').textContent = match ? 'Circuito aproximado según tu ubicación.' : 'No encontramos un límite de circuito que cubra tu ubicación.';
    dom('locate').disabled = false;
  }, () => {
    dom('map-message').textContent = none;
    dom('locate').disabled = false;
  }, { timeout: 12000, maximumAge: 180000 });
});

const searchDialog = dom('search-dialog');
for (const button of document.querySelectorAll('[data-search]')) {
  button.addEventListener('click', () => {
    searchDialog.showModal();
    dom('search-input').value = '';
    search();
    loadCatalog().then(() => { if (searchDialog.open) search(); });
  });
}
dom('search-input').addEventListener('input', search);
dom('close-search').addEventListener('click', () => searchDialog.close());
const nameDialog = dom('name-dialog');
dom('favorite').addEventListener('click', () => {
  const code = codeOnScreen();
  const saved = Object.hasOwn(favorite, code);
  dom('name-title').textContent = saved ? 'Editar favorito' : 'Guardar circuito';
  dom('name-input').value = favorite[code] || '';
  dom('remove-favorite').hidden = !saved;
  nameDialog.showModal();
});
dom('remove-favorite').addEventListener('click', () => {
  delete favorite[codeOnScreen()];
  save('favorites', favorite);
  nameDialog.close();
  renderSummary();
});
dom('close-name').addEventListener('click', () => nameDialog.close());
dom('name-form').addEventListener('submit', event => {
  event.preventDefault();
  const code = codeOnScreen();
  selected = code;
  favorite[code] = dom('name-input').value.trim();
  save('favorites', favorite);
  save('selected', selected);
  nameDialog.close();
  renderSummary();
});
function chooseRange(showWeek) {
  week = showWeek;
  dom('day-range').setAttribute('aria-pressed', String(!week));
  dom('week-range').setAttribute('aria-pressed', String(week));
  renderHistory(events(codeOnScreen()));
}
dom('day-range').addEventListener('click', () => chooseRange(false));
dom('week-range').addEventListener('click', () => chooseRange(true));
dom('solar-form').addEventListener('submit', event => event.preventDefault());
dom('solar-form').addEventListener('input', () => { if (forecast) renderSolar(); });
dom('refresh').addEventListener('click', () => {
  refresh();
  if (!dom('mapa').hidden) loadCatalog().then(renderMap);
  if (!dom('solar').hidden) loadSolar(true);
});
window.addEventListener('hashchange', changeTab);
window.addEventListener('online', refresh);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && Date.now() - (snapshot?.checked || 0) >= 3 * 60000) refresh();
});
setInterval(() => { if (!document.hidden) refresh(); }, 3 * 60000);

feedText();
renderSummary();
changeTab();
refresh();
loadCatalog();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
