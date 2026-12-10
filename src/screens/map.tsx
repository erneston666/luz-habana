import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useRouter } from 'expo-router';
import { LocateFixed, MapPin } from '../ui/icons';
import { useData } from '../data/provider';
import type { Circuit, Point } from '../data/model';
import { Badge, SearchAction } from '../ui/common';
import { CircuitSearch } from '../ui/search';
import { contains, drawMap } from '../ui/charts';

export function MapScreen() {
  const { catalog, catalogStatus, dark, eventsFor, preferences, updatePreferences } = useData();
  const [municipality, setMunicipality] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [marker, setMarker] = useState<Point | null>(null);
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const hit = useRef<((x: number, y: number) => Circuit | undefined) | null>(null);
  const router = useRouter();
  const towns = useMemo(() => [...new Set(catalog.flatMap(item => item.towns))].sort((a, b) => a.localeCompare(b, 'es-CU')), [catalog]);
  const filtered = useMemo(() => catalog.filter(item => !municipality || item.towns.includes(municipality)), [catalog, municipality]);
  const chosen = catalog.find(item => item.code === picked);

  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    const render = () => {
      hit.current = drawMap(node, filtered, code => eventsFor(code).at(-1)?.state ?? 'unknown',
        picked ?? preferences.selected, marker, Boolean(municipality));
    };
    const observer = new ResizeObserver(render);
    observer.observe(node);
    render();
    return () => observer.disconnect();
  }, [filtered, dark, eventsFor, picked, marker, preferences.selected, municipality]);

  function locate() {
    if (!navigator.geolocation) {
      setMessage('Safari no pudo acceder a la ubicación. Puedes elegir un municipio o buscar tu dirección.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      const point: Point = [coords.longitude, coords.latitude];
      const circuit = catalog.find(item => contains(item.shape, point));
      setMarker(point);
      setMunicipality(circuit?.towns[0] ?? '');
      setPicked(circuit?.code ?? null);
      setMessage(circuit ? 'Circuito aproximado según tu ubicación.' : 'Tu ubicación queda fuera de los límites estimados del catálogo.');
      setLocating(false);
    }, () => {
      setMessage('Safari no pudo obtener tu ubicación. Puedes elegir un municipio o buscar tu dirección.');
      setLocating(false);
    }, { timeout: 12_000, maximumAge: 180_000 });
  }

  function openCircuit(code: string) {
    updatePreferences(old => ({ ...old, selected: code }));
    router.navigate('/');
  }

  return (
    <>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div><p className="eyebrow">La Habana</p><h1 className="page-title">Mapa de circuitos</h1></div>
        <button type="button" className="primary-action" disabled={!catalog.length || locating} onClick={locate}>
          <LocateFixed size={17} color="currentColor" /> {locating ? 'Buscando…' : 'Mi ubicación'}
        </button>
      </div>
      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(285px,1fr)]">
        <section className="card" aria-label="Mapa">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="municipality" className="text-sm font-semibold text-secondary">Municipio</label>
            <select id="municipality" className="field max-w-[225px]" value={municipality}
              onChange={event => { setMunicipality(event.target.value); setPicked(null); setMessage(''); }}>
              <option value="">Toda La Habana</option>
              {towns.map(town => <option key={town}>{town}</option>)}
            </select>
          </div>
          <canvas ref={canvas} className="h-[310px] touch-pan-y rounded-md border border-border bg-subtle sm:h-[430px]"
            role="img" aria-label="Mapa de estados. También puedes elegir un circuito en la lista."
            onClick={event => {
              const rect = event.currentTarget.getBoundingClientRect();
              const circuit = hit.current?.(event.clientX - rect.left - event.currentTarget.clientLeft, event.clientY - rect.top - event.currentTarget.clientTop);
              if (circuit) setPicked(circuit.code);
            }} />
          {(!catalog.length || message) && (
            <p role="status" className="mt-3 text-sm text-muted">{message || (catalogStatus === 'loading' ? 'Cargando el mapa…' : 'El mapa todavía no está guardado. Conéctate y toca Actualizar.')}</p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Badge state="on" /><Badge state="off" /><Badge state="unknown" />
          </div>
          {chosen && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md bg-subtle p-3">
              <span className="flex items-center gap-2 text-sm font-semibold text-ink"><MapPin size={16} color="var(--link)" />{chosen.code} · {chosen.towns.join(' · ')}</span>
              <button type="button" className="secondary-action" onClick={() => openCircuit(chosen.code)}>Ver circuito</button>
            </div>
          )}
          <p className="mt-3 text-xs text-muted">
            Límites estimados de <a className="text-link underline" href="https://hl.dmcaribe.com/" target="_blank" rel="noopener noreferrer">¿Hay Luz?</a>
            {' · © '}<a className="text-link underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>
          </p>
        </section>
        <section className="card">
          <div className="card-header"><h2 className="card-title">Circuitos</h2><SearchAction label="Buscar" onClick={() => setSearch(true)} /></div>
          <ul className="max-h-[370px] overflow-y-auto divide-y divide-border">
            {filtered.map(item => (
              <li key={item.code}>
                <button type="button" className="flex min-h-12 w-full items-center gap-2 rounded-sm px-1 py-2 text-left hover:bg-subtle"
                  onClick={() => openCircuit(item.code)}>
                  <span className="min-w-0 flex-1">
                    <strong className="block text-sm text-ink">{item.code}</strong>
                    <span className="block text-xs text-muted">{item.towns.join(' · ')}</span>
                  </span>
                  <Badge state={eventsFor(item.code).at(-1)?.state ?? 'unknown'} />
                </button>
              </li>
            ))}
          </ul>
          {!filtered.length && <Link href="/" className="text-sm text-link underline">Volver al resumen</Link>}
        </section>
      </div>
      {search && <CircuitSearch close={() => setSearch(false)} onChoose={openCircuit} />}
    </>
  );
}
