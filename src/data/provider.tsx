import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { DAY, defaultPreferences, summarize } from './model';
import type { Circuit, Event, Feed, Forecast, Preferences } from './model';
import { loadCatalog, loadFeed, loadSolar } from './sources';
import { readLocal, writeLocal } from './storage';

const POLL = 3 * 60_000;
const EMPTY_CATALOG: Circuit[] = [];

type Data = {
  ready: boolean;
  feed: Feed | null;
  feedStatus: 'loading' | 'ready' | 'offline' | 'error';
  catalog: Circuit[];
  catalogStatus: 'loading' | 'ready' | 'error';
  preferences: Preferences;
  forecast: Forecast | null;
  forecastStatus: 'loading' | 'ready' | 'offline' | 'error';
  dark: boolean;
  refreshing: boolean;
  storageError: boolean;
  eventsFor: (code: string) => Event[];
  updatePreferences: (edit: (previous: Preferences) => Preferences) => void;
  refresh: () => Promise<void>;
  updateSolar: (force?: boolean) => Promise<void>;
};
const AppData = createContext<Data | null>(null);

export function DataProvider({ children }: PropsWithChildren) {
  const [ready, setReady] = useState(false);
  const [feed, setFeed] = useState<Feed | null>(null);
  const [feedStatus, setFeedStatus] = useState<Data['feedStatus']>('loading');
  const [catalog, setCatalog] = useState<Data['catalog']>(EMPTY_CATALOG);
  const [catalogStatus, setCatalogStatus] = useState<Data['catalogStatus']>('loading');
  const [forecast, setForecast] = useState<Forecast | null>(null);
  const [forecastStatus, setForecastStatus] = useState<Data['forecastStatus']>('loading');
  const [preferences, setPreferences] = useState(defaultPreferences);
  const [systemDark, setSystemDark] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const feedRef = useRef<Feed | null>(null);
  const mapRef = useRef<{ items: Circuit[]; checked: number } | undefined>(undefined);
  const forecastRef = useRef<Forecast | null>(null);
  const preferencesRef = useRef(defaultPreferences);
  const refreshingRef = useRef(false);
  const catalogBusy = useRef(false);
  const solarBusy = useRef(false);
  const dark = preferences.theme === 'system' ? systemDark : preferences.theme === 'dark';

  function cacheMap(data: { items: Circuit[]; checked: number }) {
    mapRef.current = data;
    setCatalog(data.items);
    setCatalogStatus('ready');
  }

  const updateMap = useCallback(async () => {
    if (catalogBusy.current || (mapRef.current && Date.now() - mapRef.current.checked < DAY)) return;
    catalogBusy.current = true;
    try {
      const result = await loadCatalog();
      cacheMap(result);
      await writeLocal('catalog', result).catch(() => setStorageError(true));
    } catch {
      if (!mapRef.current) setCatalogStatus('error');
    } finally { catalogBusy.current = false; }
  }, []);

  const refresh = useCallback(async () => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    setRefreshing(true);
    void updateMap();
    try {
      const result = await loadFeed(feedRef.current);
      await writeLocal('feed', result).catch(() => setStorageError(true));
      feedRef.current = result;
      setFeed(result);
      setFeedStatus('ready');
    } catch {
      setFeedStatus(feedRef.current ? 'offline' : 'error');
    } finally {
      refreshingRef.current = false;
      setRefreshing(false);
    }
  }, [updateMap]);

  const updateSolar = useCallback(async (force = false) => {
    if (solarBusy.current || (!force && forecastRef.current && Date.now() - forecastRef.current.checked < 30 * 60_000)) return;
    solarBusy.current = true;
    try {
      const result = await loadSolar();
      forecastRef.current = result;
      setForecast(result);
      setForecastStatus('ready');
      await writeLocal('forecast', result).catch(() => setStorageError(true));
    } catch {
      setForecastStatus(forecastRef.current ? 'offline' : 'error');
    } finally { solarBusy.current = false; }
  }, []);

  useEffect(() => {
    let active = true;
    async function boot() {
      try {
        const [savedFeed, savedMap, savedPrefs, savedForecast] = await Promise.all([
          readLocal('feed'), readLocal('catalog'), readLocal('preferences'), readLocal('forecast'),
        ]);
        if (!active) return;
        if (savedPrefs) {
          preferencesRef.current = { ...defaultPreferences, ...savedPrefs };
          setPreferences(preferencesRef.current);
        }
        if (savedFeed) {
          feedRef.current = savedFeed;
          setFeed(savedFeed);
          setFeedStatus(navigator.onLine && Date.now() - savedFeed.checked < POLL ? 'ready' : 'offline');
        }
        if (savedMap) cacheMap(savedMap);
        if (savedForecast) {
          forecastRef.current = savedForecast;
          setForecast(savedForecast);
          setForecastStatus(Date.now() - savedForecast.checked < 30 * 60_000 && navigator.onLine ? 'ready' : 'offline');
        }
      } catch {
        if (active) setStorageError(true);
      }
      if (!active) return;
      setReady(true);
      if (!feedRef.current || Date.now() - feedRef.current.checked >= POLL) void refresh();
      else void updateMap();
    }
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const changeTheme = () => setSystemDark(media.matches);
    const whenVisible = () => {
      if (!document.hidden && Date.now() - (feedRef.current?.checked ?? 0) >= POLL) void refresh();
    };
    const whenOnline = () => void refresh();
    const whenOffline = () => {
      if (feedRef.current) setFeedStatus('offline');
      if (forecastRef.current) setForecastStatus('offline');
    };
    media.addEventListener('change', changeTheme);
    changeTheme();
    window.addEventListener('online', whenOnline);
    window.addEventListener('offline', whenOffline);
    document.addEventListener('visibilitychange', whenVisible);
    const timer = window.setInterval(whenVisible, POLL);
    void boot();
    return () => {
      active = false;
      media.removeEventListener('change', changeTheme);
      window.removeEventListener('online', whenOnline);
      window.removeEventListener('offline', whenOffline);
      document.removeEventListener('visibilitychange', whenVisible);
      window.clearInterval(timer);
    };
  }, [refresh, updateMap]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0E1220' : '#EEF1F8');
  }, [dark]);

  const updatePreferences = useCallback((edit: (previous: Preferences) => Preferences) => {
    const next = edit(preferencesRef.current);
    preferencesRef.current = next;
    setPreferences(next);
    void writeLocal('preferences', next).catch(() => setStorageError(true));
  }, []);

  const series = useMemo(() => summarize(feed), [feed]);
  const catalogByCode = useMemo(() => new Map(catalog.map(item => [item.code, item])), [catalog]);
  const eventsFor = useCallback((code: string) => {
    if (Object.hasOwn(series, code)) return series[code];
    const aliases = catalogByCode.get(code)?.aliases ?? [];
    let latest: Event[] = [];
    for (const alias of aliases) {
      const events = Object.hasOwn(series, alias) ? series[alias] : [];
      if ((events.at(-1)?.seen ?? 0) > (latest.at(-1)?.seen ?? 0)) latest = events;
    }
    return latest;
  }, [catalogByCode, series]);

  return (
    <AppData.Provider value={{
      ready, feed, feedStatus, catalog, catalogStatus, preferences, forecast, forecastStatus,
      dark, refreshing, storageError, eventsFor, updatePreferences, refresh, updateSolar,
    }}>
      {children}
    </AppData.Provider>
  );
}

export function useData() {
  const app = useContext(AppData);
  if (!app) throw new Error('Falta el proveedor de datos');
  return app;
}
