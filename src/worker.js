const ORIGIN = 'https://hl.dmcaribe.com';
const FEED = ORIGIN + '/api/v1/feed/hab';
const MAP = ORIGIN + '/api/v1/map/hab/habana_circuitos.geojson';
const SOLAR = 'https://api.open-meteo.com/v1/forecast?latitude=23.1136&longitude=-82.3666&hourly=shortwave_radiation&timezone=America%2FHavana&forecast_days=2';
const DAY = 86400000;
const MINUTE = 60000;
const CODE = /^[A-Z0-9]{1,12}$/;
const siteCache = new Map();
const inFlight = new Map();

async function upstream(url) {
  const response = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return response.json();
}

async function refreshNoticeFeed(previous) {
  let seq = previous?.seq;
  let epoch = previous?.epoch;
  let notices = new Map((previous?.notices || []).map(notice => [notice.id, notice]));
  for (let page = 0; page < 12; page++) {
    const url = new URL(FEED);
    if (seq) url.searchParams.set('since', seq);
    if (epoch) url.searchParams.set('epoch', epoch);
    const result = await upstream(url);
    if (result.format !== 1 || !Array.isArray(result.notices) || !Number.isFinite(result.coverage?.to)) {
      throw new Error('Formato de avisos inesperado');
    }
    if (result.reset || (epoch && epoch !== result.epoch)) notices = new Map();
    for (const notice of result.notices) {
      if (Number.isInteger(notice.id) && (!notices.has(notice.id) || notice.rev >= notices.get(notice.id).rev)) {
        notices.set(notice.id, notice);
      }
    }
    if (!result.more) {
      return {
        seq: result.seq,
        epoch: result.epoch,
        notices: [...notices.values()].filter(notice => notice.posted >= result.coverage.from),
        coverage: result.coverage,
        fresh: result.fresh === true,
        transfers: result.transfers || [],
        faults: result.faults || [],
        trips: result.trips || [],
        groups: result.one || [],
        daf: result.dafPlan?.weeks?.map(week => ({ ...week, post: result.dafPlan.post })) || result.daf || [],
      };
    }
    if (result.seq === seq && result.epoch === epoch) throw new Error('El feed repitió una página');
    seq = result.seq;
    epoch = result.epoch;
  }
  throw new Error('El feed quedó incompleto');
}

export function summarizeFeed(feed) {
  const byCode = new Map();
  for (const notice of feed.notices) {
    for (const item of notice.evidence || []) {
      if (!CODE.test(item.code) || !Number.isFinite(item.at) || !['on','off','dropped'].includes(item.state)) continue;
      if (item.at > feed.coverage.to || item.at < feed.coverage.from - DAY) continue;
      const groups = feed.groups.filter(group => group.circuits?.some(member =>
        member.code === item.code && Date.parse(member.from) <= item.at &&
        (!member.until || item.at < Date.parse(member.until))));
      const codes = new Set([item.code]);
      for (const group of groups) {
        for (const member of group.circuits) {
          if (CODE.test(member.code) && Date.parse(member.from) <= item.at &&
              (!member.until || item.at < Date.parse(member.until))) codes.add(member.code);
        }
      }
      for (const code of codes) {
        if (!byCode.has(code)) byCode.set(code, []);
        byCode.get(code).push([item.at, item.state === 'dropped' ? 'unknown' : item.state, notice.id, item.why || '']);
      }
    }
  }
  const series = Object.create(null);
  const cutoff = feed.coverage.to - 8 * DAY;
  for (const [code, events] of byCode) {
    events.sort((a, b) => a[0] - b[0] || a[2] - b[2]);
    const changes = [];
    for (const event of events) {
      let last = changes.at(-1);
      if (last?.at === event[0] && last.state !== event[1]) {
        changes.pop();
        last = changes.at(-1);
      }
      if (last?.state === event[1]) {
        last.seen = event[0];
        last.post = event[2];
        last.why = event[3];
      } else {
        changes.push({ at: event[0], state: event[1], post: event[2], why: event[3], seen: event[0] });
      }
    }
    const firstRecent = changes.findIndex(event => event.at >= cutoff);
    series[code] = changes.slice(firstRecent === -1 ? -1 : Math.max(0, firstRecent - 1));
  }
  return {
    coverage: feed.coverage, fresh: feed.fresh,
    series, faults: feed.faults, transfers: feed.transfers, trips: feed.trips,
    daf: feed.daf.filter(week => week.to >= feed.coverage.to).slice(0, 6),
  };
}

async function circuitMap() {
  const map = await upstream(MAP);
  if (!Array.isArray(map.features)) throw new Error('Mapa no disponible');
  return {
    version: map.metadata?.version,
    features: map.features.filter(({ properties }) => CODE.test(properties?.circuito)).map(({ properties, geometry }) => ({
      code: properties.circuito,
      towns: properties.municipios || [],
      aliases: properties.codigos_originales || [],
      description: properties.descripcion || '',
      shape: geometry ? { type: geometry.type, coordinates: geometry.coordinates } : null,
    })),
  };
}

async function solarForecast() {
  const data = await upstream(SOLAR);
  if (!data.hourly?.time?.length || !Array.isArray(data.hourly.shortwave_radiation)) throw new Error('Pronóstico vacío');
  const days = {};
  data.hourly.time.forEach((timestamp, index) => {
    const date = timestamp.slice(0, 10);
    if (!days[date]) days[date] = [];
    days[date].push(data.hourly.shortwave_radiation[index]);
  });
  return { days };
}

const routes = {
  '/api/avisos': { maxAge: 3 * MINUTE, stale: 2 * DAY, load: refreshNoticeFeed, client: summarizeFeed },
  '/api/circuitos': { maxAge: DAY, stale: 7 * DAY, load: circuitMap },
  '/api/solar': { maxAge: 30 * MINUTE, stale: 2 * 60 * MINUTE, load: solarForecast },
};

async function getRecord(path, url, route, context) {
  const cache = globalThis.caches?.default;
  const cacheKey = new Request(new URL('/internal-cache/v1' + path, url));
  let previous = siteCache.get(path);
  if (!previous && cache) {
    const stored = await cache.match(cacheKey).catch(() => null);
    if (stored) previous = await stored.json().catch(() => undefined);
  }
  if (previous && Date.now() - previous.checked < route.maxAge) return { record: previous };
  // A Cloudflare request cannot await network I/O started by a different request.
  if (!context && inFlight.has(path)) return inFlight.get(path);
  const work = (async () => {
    try {
      const data = await route.load(previous?.data);
      const record = { data, checked: Date.now() };
      if (route.client) record.summary = route.client(data);
      siteCache.set(path, record);
      if (cache && context) {
        const response = Response.json(record, { headers: { 'cache-control': 'public, max-age=' + route.stale / 1000 } });
        context.waitUntil(cache.put(cacheKey, response).catch(() => {}));
      }
      return { record };
    } catch (error) {
      console.error(path, error.message);
      if (previous && Date.now() - previous.checked < route.stale) return { record: previous, stale: true };
      throw error;
    }
  })().finally(() => { if (!context) inFlight.delete(path); });
  if (!context) inFlight.set(path, work);
  return work;
}

export function worker(assets) {
  return {
    async fetch(request, _environment, context) {
      const url = new URL(request.url);
      const { pathname } = url;
      const headers = {
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'strict-origin-when-cross-origin',
        'permissions-policy': 'geolocation=(self)',
      };
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response('Método no permitido', { status: 405, headers: { ...headers, allow: 'GET, HEAD' } });
      }
      if (Object.hasOwn(routes, pathname)) {
        const route = routes[pathname];
        try {
          const { record, stale = false } = await getRecord(pathname, url, route, context);
          const data = record.summary ?? record.data;
          headers['cache-control'] = 'no-store';
          const body = { ...data, checked: record.checked, stale };
          return request.method === 'HEAD' ? new Response(null, { headers: { ...headers, 'content-type': 'application/json' } }) : Response.json(body, { headers });
        } catch {
          return Response.json({ error: 'La fuente no responde. Intenta actualizar en unos minutos.' }, { status: 503, headers });
        }
      }
      const key = pathname === '/' ? '/index.html' : pathname;
      if (!Object.hasOwn(assets, key)) return new Response('Página no encontrada', { status: 404, headers });
      const [type, data, binary] = assets[key];
      headers['content-type'] = type;
      headers['cache-control'] = key.endsWith('.png') ? 'public, max-age=86400' : 'no-cache';
      headers['content-security-policy'] = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'";
      return new Response(request.method === 'HEAD' ? null : binary ? Uint8Array.from(atob(data), char => char.charCodeAt(0)) : data, { headers });
    },
  };
}
