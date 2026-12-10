import { CIRCUIT_CODE, refreshFeed } from './model';
import type { Circuit, Feed, FeedPage, Forecast, Shape } from './model';

const SOLAR_URL = 'https://api.open-meteo.com/v1/forecast?latitude=23.1136&longitude=-82.3666&hourly=shortwave_radiation&timezone=America%2FHavana&forecast_days=2';

async function json<T>(path: string): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25_000);
  try {
    const response = await fetch(path, { signal: controller.signal, cache: 'no-store', credentials: 'omit' });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

export function loadFeed(previous: Feed | null) {
  return refreshFeed(previous, async ({ since, epoch }) => {
    const params = new URLSearchParams();
    if (since !== undefined) params.set('since', String(since));
    if (epoch) params.set('epoch', epoch);
    const query = params.toString();
    return json<FeedPage>('/api/avisos' + (query ? '?' + query : ''));
  });
}

type UpstreamCircuit = {
  properties?: { circuito?: string; municipios?: string[]; codigos_originales?: string[]; descripcion?: string };
  geometry: Shape | null;
};
export async function loadCatalog(): Promise<{ items: Circuit[]; checked: number }> {
  const response = await json<{ features: UpstreamCircuit[] }>('/api/circuitos');
  if (!Array.isArray(response.features)) throw new Error('Catálogo no disponible');
  const items = response.features.flatMap(({ properties, geometry }) => {
    const code = properties?.circuito;
    if (!code || !CIRCUIT_CODE.test(code)) return [];
    return [{
      code, towns: properties.municipios ?? [], aliases: properties.codigos_originales ?? [],
      description: properties.descripcion ?? '', shape: geometry,
    }];
  });
  if (!items.length) throw new Error('El catálogo llegó vacío');
  items.sort((a, b) => a.code.localeCompare(b.code, 'es-CU', { numeric: true }));
  return { items, checked: Date.now() };
}

export async function loadSolar(): Promise<Forecast> {
  const data = await json<{ hourly: { time: string[]; shortwave_radiation: Array<number | null> } }>(SOLAR_URL);
  if (!data.hourly?.time?.length || !Array.isArray(data.hourly.shortwave_radiation)) throw new Error('Pronóstico vacío');
  const days: Forecast['days'] = {};
  data.hourly.time.forEach((timestamp, index) => {
    const date = timestamp.slice(0, 10);
    days[date] ??= [];
    days[date].push(data.hourly.shortwave_radiation[index] ?? null);
  });
  return { days, checked: Date.now() };
}
