export const DAY = 86_400_000;
export const HOUR = 3_600_000;
export const HAVANA_ZONE = 'America/Havana';
export const TELEGRAM = 'https://t.me/EmpresaElectricaDeLaHabana/';
export const CIRCUIT_CODE = /^[A-Z0-9]{1,12}$/;

export type State = 'on' | 'off' | 'unknown';
export const labels: Record<State, string> = {
  on: 'Hay luz', off: 'No hay luz', unknown: 'Sin confirmación',
};
export type Point = [number, number];
export type Shape =
  | { type: 'Point'; coordinates: Point }
  | { type: 'Polygon'; coordinates: Point[][] }
  | { type: 'MultiPolygon'; coordinates: Point[][][] };
export type Circuit = { code: string; towns: string[]; aliases: string[]; description: string; shape: Shape | null };
export type Evidence = { code: string; at: number; state: 'on' | 'off' | 'dropped'; why?: string };
export type Notice = { id: number; rev: number; posted: number; evidence?: Evidence[] };
export type Event = { at: number; state: State; post: number; why: string; seen: number };
type Member = { code: string; from: string; until?: string };
type Coverage = { from: number; to: number };
type Transfer = { code: string; to: string[]; post: number; part?: boolean };
type Fault = { code: string; post: number; what: string; where?: string };
type Trip = { code: string; post: number; count: number };
type Daf = { from: number; to: number; group: string; codes: string[]; post?: number };
export type Feed = {
  seq: number; epoch: string; notices: Notice[]; coverage: Coverage; fresh: boolean; checked: number;
  transfers: Transfer[]; faults: Fault[]; trips: Trip[]; groups: { circuits: Member[] }[]; daf: Daf[];
};
export type FeedPage = {
  format: number; seq: number; epoch: string; more: boolean; reset: boolean; fresh: boolean;
  coverage: Coverage; notices: Notice[]; transfers?: Transfer[]; faults?: Fault[]; trips?: Trip[];
  one?: { circuits: Member[] }[]; dafPlan?: { post?: number; weeks: Daf[] }; daf?: Daf[];
};
export type Forecast = { days: Record<string, Array<number | null>>; checked: number };
export type Preferences = {
  selected: string | null;
  favorites: Record<string, string>;
  theme: 'system' | 'light' | 'dark';
  panelCount: number;
  panelWatts: number;
};
export const defaultPreferences: Preferences = {
  selected: null, favorites: {}, theme: 'system', panelCount: 4, panelWatts: 500,
};

export async function refreshFeed(
  previous: Feed | null,
  fetchPage: (cursor: { since?: number; epoch?: string }) => Promise<FeedPage>,
): Promise<Feed> {
  let seq = previous?.seq;
  let epoch = previous?.epoch;
  let notices = new Map((previous?.notices ?? []).map(notice => [notice.id, notice]));
  for (let page = 0; page < 12; page += 1) {
    const result = await fetchPage({ since: seq, epoch });
    if (result.format !== 1 || !Array.isArray(result.notices) || !result.epoch ||
        !Number.isSafeInteger(result.seq) || !Number.isFinite(result.coverage?.to) ||
        !Number.isFinite(result.coverage?.from) || result.coverage.from > result.coverage.to) {
      throw new Error('Formato de avisos inesperado');
    }
    if (result.reset || (epoch && epoch !== result.epoch)) notices = new Map();
    for (const notice of result.notices) {
      if (Number.isSafeInteger(notice.id) && (!notices.has(notice.id) || notice.rev >= notices.get(notice.id)!.rev)) {
        notices.set(notice.id, notice);
      }
    }
    if (!result.more) {
      return {
        seq: result.seq, epoch: result.epoch, fresh: result.fresh === true, checked: Date.now(),
        notices: [...notices.values()].filter(notice => notice.posted >= result.coverage.from),
        coverage: result.coverage, transfers: result.transfers ?? [], faults: result.faults ?? [],
        trips: result.trips ?? [], groups: result.one ?? [],
        daf: result.dafPlan?.weeks.map(week => ({ ...week, post: result.dafPlan?.post })) ?? result.daf ?? [],
      };
    }
    if (result.seq === seq && result.epoch === epoch) throw new Error('El feed repitió una página');
    seq = result.seq;
    epoch = result.epoch;
  }
  throw new Error('El feed quedó incompleto');
}

export function summarize(feed: Feed | null): Record<string, Event[]> {
  const series: Record<string, Event[]> = Object.create(null);
  if (!feed) return series;
  const byCode = new Map<string, Event[]>();
  for (const notice of feed.notices) {
    for (const item of notice.evidence ?? []) {
      if (!CIRCUIT_CODE.test(item.code) || !Number.isFinite(item.at) ||
          !['on', 'off', 'dropped'].includes(item.state) ||
          item.at > feed.coverage.to || item.at < feed.coverage.from - DAY) continue;
      const groupAt = (member: Member) => Date.parse(member.from) <= item.at &&
        (!member.until || item.at < Date.parse(member.until));
      const codes = new Set([item.code]);
      for (const group of feed.groups) {
        if (!group.circuits?.some(member => member.code === item.code && groupAt(member))) continue;
        for (const member of group.circuits) {
          if (CIRCUIT_CODE.test(member.code) && groupAt(member)) codes.add(member.code);
        }
      }
      for (const code of codes) {
        const events = byCode.get(code) ?? [];
        events.push({
          at: item.at, state: item.state === 'dropped' ? 'unknown' : item.state,
          post: notice.id, why: item.why ?? '', seen: item.at,
        });
        byCode.set(code, events);
      }
    }
  }
  const cutoff = feed.coverage.to - 8 * DAY;
  for (const [code, events] of byCode) {
    events.sort((a, b) => a.at - b.at || a.post - b.post);
    const changes: Event[] = [];
    for (const event of events) {
      let last = changes.at(-1);
      if (last?.at === event.at && last.state !== event.state) {
        changes.pop();
        last = changes.at(-1);
      }
      if (last?.state === event.state) {
        last.seen = event.at;
        last.post = event.post;
        last.why = event.why;
      } else changes.push(event);
    }
    const firstRecent = changes.findIndex(event => event.at >= cutoff);
    series[code] = changes.slice(firstRecent === -1 ? -1 : Math.max(0, firstRecent - 1));
  }
  return series;
}

export type Interval = { from: number; to: number; state: State };
export function intervals(data: Event[], start: number, end: number, coverageEnd: number): Interval[] {
  const result: Interval[] = [];
  let state: State = 'unknown';
  let cursor = start;
  const limit = Math.min(coverageEnd, end);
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

const localClock = new Intl.DateTimeFormat('en-CA', {
  timeZone: HAVANA_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
function localEpoch(time: number) {
  const parts = Object.fromEntries(localClock.formatToParts(time).map(part => [part.type, Number(part.value)]));
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
}
export function havanaDate(time: number) {
  return new Date(localEpoch(time)).toISOString().slice(0, 10);
}

export function midnight(time: number, offset: number) {
  const day = Math.floor(localEpoch(time) / DAY) * DAY + offset * DAY;
  const adjusted = day - (localEpoch(day) - day);
  return day - (localEpoch(adjusted) - adjusted);
}

export const dateFormat = new Intl.DateTimeFormat('es-CU', { timeZone: HAVANA_ZONE, dateStyle: 'medium', timeStyle: 'short' });
export const timeFormat = new Intl.DateTimeFormat('es-CU', { timeZone: HAVANA_ZONE, hour: 'numeric', minute: '2-digit' });
export const dayFormat = new Intl.DateTimeFormat('es-CU', { timeZone: HAVANA_ZONE, weekday: 'short', day: 'numeric' });
export const decimal = new Intl.NumberFormat('es-CU', { maximumFractionDigits: 1 });
export function duration(milliseconds: number) {
  const minutes = Math.max(0, Math.round(milliseconds / 60_000));
  const hours = Math.floor(minutes / 60);
  if (!hours) return minutes + ' min';
  return hours + ' h' + (minutes % 60 ? ' ' + minutes % 60 + ' min' : '');
}
export function normalize(text: string) {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}
