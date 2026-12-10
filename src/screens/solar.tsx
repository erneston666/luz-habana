import { useEffect, useRef, useState } from 'react';
import { Sun } from '../ui/icons';
import { dateFormat, decimal, havanaDate } from '../data/model';
import { useData } from '../data/provider';
import { drawSolar } from '../ui/charts';

export function SolarScreen() {
  const { dark, forecast, forecastStatus, preferences, ready, updatePreferences, updateSolar } = useData();
  const [count, setCount] = useState<string | null>(null);
  const [watts, setWatts] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const validCount = Number.isInteger(Number(count)) && Number(count) >= 1 && Number(count) <= 100;
  const validWatts = Number.isInteger(Number(watts)) && Number(watts) >= 50 && Number(watts) <= 900;
  const displayCount = count ?? String(preferences.panelCount);
  const displayWatts = watts ?? String(preferences.panelWatts);
  const haveEstimate = (count === null || validCount) && (watts === null || validWatts);

  useEffect(() => { if (ready) void updateSolar(); }, [ready, updateSolar]);
  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    const render = () => drawSolar(node, Object.values(forecast?.days ?? {}));
    const observer = new ResizeObserver(render);
    observer.observe(node);
    render();
    return () => observer.disconnect();
  }, [forecast, dark]);

  const days = Object.entries(forecast?.days ?? {});
  const today = havanaDate(Date.now());
  const tomorrow = havanaDate(Date.now() + 86_400_000);
  const note = forecast
    ? (forecastStatus === 'offline' ? 'Pronóstico guardado · ' : 'Consulta de Open-Meteo · ') + dateFormat.format(forecast.checked)
    : (forecastStatus === 'error' ? 'No se pudo consultar el pronóstico.' : 'Consultando Open-Meteo…');

  return (
    <>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div><p className="eyebrow">La Habana</p><h1 className="page-title">Pronóstico solar</h1></div>
        <button type="button" className="secondary-action" onClick={() => void updateSolar(true)}>Consultar pronóstico</button>
      </div>
      <section className="card max-w-[820px]">
        <h2 className="card-title inline-flex items-center gap-2"><Sun size={17} color="var(--link)" /> Radiación solar</h2>
        <p role="status" className="mt-2 text-sm text-muted">{note}</p>
        {days.length > 0 && (
          <div className="my-4 grid grid-cols-2 gap-3">
            {days.map(([date, values]) => {
              const sun = values.reduce<number>((total, value) => total + (value ?? 0), 0) / 1000;
              const production = sun * 0.8 * Number(displayCount) * Number(displayWatts) / 1000;
              return (
                <div key={date} className="rounded-md border border-border bg-subtle p-3">
                  <div className="text-sm font-semibold text-muted">{date === today ? 'Hoy' : date === tomorrow ? 'Mañana' : date.split('-').reverse().join('/')}</div>
                  <strong className="mt-1 block text-[20px] text-ink sm:text-2xl">{decimal.format(sun)} kWh/m²</strong>
                  {haveEstimate && <p className="mt-1 text-sm text-secondary">≈ {decimal.format(production)} kWh con tus paneles</p>}
                </div>
              );
            })}
          </div>
        )}
        <canvas ref={canvas} className={days.length ? 'h-[175px]' : 'hidden'} role="img"
          aria-label="Radiación por hora. Línea continua para el primer día y discontinua para el segundo." />
        <div className="my-4 grid grid-cols-2 gap-3">
          <label className="text-sm font-semibold text-secondary">
            Paneles
            <input type="number" className="field mt-1" min={1} max={100} inputMode="numeric" value={displayCount}
              onChange={event => {
                const value = event.currentTarget.value;
                setCount(value);
                const number = Number(value);
                if (Number.isInteger(number) && number >= 1 && number <= 100) updatePreferences(old => ({ ...old, panelCount: number }));
              }} />
          </label>
          <label className="text-sm font-semibold text-secondary">
            Vatios por panel
            <input type="number" className="field mt-1" min={50} max={900} inputMode="numeric" value={displayWatts}
              onChange={event => {
                const value = event.currentTarget.value;
                setWatts(value);
                const number = Number(value);
                if (Number.isInteger(number) && number >= 50 && number <= 900) updatePreferences(old => ({ ...old, panelWatts: number }));
              }} />
          </label>
        </div>
        {!haveEstimate && <p className="mb-3 text-sm text-secondary" role="status">Introduce entre 1 y 100 paneles y entre 50 y 900 vatios por panel.</p>}
        <p className="text-sm leading-relaxed text-muted">El cálculo usa un rendimiento de referencia del 80 %. La producción real depende de la orientación y las sombras.</p>
        <a href="https://open-meteo.com/" className="mt-3 inline-block text-sm text-link underline" target="_blank" rel="noopener noreferrer">Datos de Open-Meteo</a>
      </section>
    </>
  );
}
