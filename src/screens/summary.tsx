import { useMemo, useState } from 'react';
import { Activity, Bell, Clock3, MapPin, Star, Zap } from '../ui/icons';
import {
  DAY, HOUR, TELEGRAM, dateFormat, dayFormat, duration, intervals, labels, midnight, timeFormat,
} from '../data/model';
import type { Event, State } from '../data/model';
import { useData } from '../data/provider';
import { Badge, Modal, OriginalNotice, SearchAction } from '../ui/common';
import { CircuitSearch } from '../ui/search';

const legend: { state: State; label: string }[] = [
  { state: 'on', label: 'Con luz' },
  { state: 'off', label: 'Sin luz' },
  { state: 'unknown', label: 'Sin datos' },
];

function History({ events, coverage }: { events: Event[]; coverage: number }) {
  const [weekly, setWeekly] = useState(false);
  const now = Date.now();
  const dates = weekly
    ? Array.from({ length: 7 }, (_, index) => [midnight(now, -index), midnight(now, 1 - index)])
    : [[now - DAY, now]];
  const rows = dates.map(([from, to]) => ({ from, to, portions: intervals(events, from, to, coverage) }));
  const totals = { on: 0, off: 0, unknown: 0 };
  for (const { portions } of rows) {
    for (const part of portions) totals[part.state] += Math.max(0, Math.min(part.to, now) - part.from);
  }
  return (
    <section className="card" aria-labelledby="history-title">
      <div className="card-header">
        <h2 id="history-title" className="card-title inline-flex items-center gap-2"><Clock3 size={17} color="var(--link)" /> Historial</h2>
        <div className="flex gap-1 rounded-md border border-border p-1 text-sm font-semibold">
          {([['24 h', false], ['7 días', true]] as const).map(([label, value]) => (
            <button key={label} type="button" aria-pressed={weekly === value} onClick={() => setWeekly(value)}
              className={'min-h-10 rounded-sm px-2.5 ' + (weekly === value ? 'bg-primary-soft text-link' : 'text-secondary hover:bg-subtle')}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {rows.map(({ from, to, portions }, index) => (
        <div key={from} className={weekly ? 'mb-2 grid grid-cols-[50px_minmax(0,1fr)] items-center gap-2' : ''}>
          {weekly && <span className="text-xs text-muted">{index === 0 ? 'Hoy' : dayFormat.format(from)}</span>}
          <div className={'flex overflow-hidden rounded-sm ' + (weekly ? 'h-4' : 'h-7')} role="img"
            aria-label={portions.map(part => labels[part.state] + ' de ' + timeFormat.format(part.from) + ' a ' + timeFormat.format(part.to)).join(', ')}>
            {portions.map(part => (
              <span key={part.from} className={'track-' + part.state} style={{ flexBasis: (part.to - part.from) / (to - from) * 100 + '%' }}
                title={labels[part.state] + ' · ' + timeFormat.format(part.from) + ' – ' + timeFormat.format(part.to)} />
            ))}
          </div>
          {!weekly && (
            <div aria-hidden="true" className="mt-2 flex justify-between text-xs text-muted">
              <span>{timeFormat.format(from)}</span><span>{timeFormat.format(from + 12 * HOUR)}</span><span>Ahora</span>
            </div>
          )}
        </div>
      ))}
      <dl className="mt-4 grid grid-cols-3 divide-x divide-border rounded-md border border-border bg-subtle py-3">
        {legend.map(({ label, state }) => (
          <div key={state} className="min-w-0 px-2 sm:px-3">
            <dt className="flex items-center gap-1 text-xs font-semibold text-muted"><i className={'size-2 shrink-0 rounded-full dot-' + state} />{label}</dt>
            <dd className="mt-1 text-sm font-extrabold tabular-nums text-ink sm:text-base">{duration(totals[state])}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function FavoriteForm({ code, close }: { code: string; close: () => void }) {
  const { preferences, updatePreferences } = useData();
  const isFavorite = Object.hasOwn(preferences.favorites, code);
  const [name, setName] = useState(preferences.favorites[code] ?? '');
  return (
    <Modal title={isFavorite ? 'Editar favorito' : 'Guardar circuito'} close={close}>
      <form onSubmit={event => {
        event.preventDefault();
        updatePreferences(old => ({ ...old, favorites: { ...old.favorites, [code]: name.trim() } }));
        close();
      }}>
        <label className="field-label" htmlFor="favorite-name">Nombre opcional</label>
        <input className="field" id="favorite-name" value={name} autoFocus maxLength={32} placeholder="Ej. Casa"
          onChange={event => setName(event.target.value)} />
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="submit" className="primary-action">Guardar circuito</button>
          {isFavorite && <button type="button" className="secondary-action" onClick={() => {
            updatePreferences(old => {
              const favorites = { ...old.favorites };
              delete favorites[code];
              return { ...old, favorites };
            });
            close();
          }}>Quitar favorito</button>}
        </div>
      </form>
    </Modal>
  );
}

export function SummaryScreen() {
  const { catalog, eventsFor, feed, preferences, ready, updatePreferences } = useData();
  const [dialog, setDialog] = useState<'search' | 'favorite' | null>(null);
  const code = preferences.selected;
  const circuit = catalog.find(item => item.code === code);
  const events = code ? eventsFor(code) : [];
  const latest = events.at(-1);
  const favorite = code ? Object.hasOwn(preferences.favorites, code) : false;
  const choose = (selected: string) => {
    updatePreferences(old => ({ ...old, selected }));
    setDialog(null);
  };
  const advisories = useMemo(() => {
    if (!feed || !code) return [];
    const results: { post?: number; label: string }[] = [];
    const transfer = feed.transfers.find(item => item.code === code);
    if (transfer?.to.length) results.push({ post: transfer.post, label: (transfer.part ? 'Traspaso parcial a ' : 'Traspaso a ') + transfer.to.join(', ') });
    const fault = feed.faults.find(item => item.code === code);
    if (fault) results.push({ post: fault.post, label: [fault.what, fault.where].filter(Boolean).join(' · ') });
    const trip = feed.trips.find(item => item.code === code);
    if (trip) results.push({ post: trip.post, label: 'Disparos recientes · ' + trip.count });
    const plan = feed.daf.find(item => item.to > Date.now() && item.codes?.includes(code));
    if (plan) results.push({ post: plan.post, label: 'Plan DAF · grupo ' + plan.group + ' · ' + dayFormat.format(plan.from) + ' a ' + dayFormat.format(plan.to - 1) });
    return results;
  }, [code, feed]);

  return (
    <>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div><p className="eyebrow">Empresa Eléctrica de La Habana</p><h1 className="page-title">Estado del circuito</h1></div>
        {code && <SearchAction onClick={() => setDialog('search')} label="Elegir circuito" />}
      </div>
      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(285px,1fr)]">
        <div className="grid min-w-0 gap-4">
          {code ? (
            <>
              <article className="card">
                <div className="card-header">
                  <p className="eyebrow mb-0">{preferences.favorites[code] || 'Último estado reportado'}</p>
                  <button type="button" aria-pressed={favorite} className="secondary-action" onClick={() => setDialog('favorite')}>
                    <Star size={16} color="var(--link)" fill={favorite ? 'var(--link)' : 'none'} /> {favorite ? 'Guardado' : 'Guardar'}
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-3 py-2">
                  <span className={'grid size-12 shrink-0 place-items-center rounded-md state-' + (latest?.state ?? 'unknown')}><Zap size={24} color="currentColor" /></span>
                  <div>
                    <h2 className="text-[27px] font-extrabold leading-tight tracking-tight text-ink">{labels[latest?.state ?? 'unknown']}</h2>
                    <p className="mt-1 text-sm text-muted">
                      {latest ? (latest.state === 'unknown' ? 'Último aviso · ' : 'Desde ') + dateFormat.format(latest.at) : 'Sin avisos recientes para este circuito'}
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap justify-between gap-2 border-t border-border pt-3 text-sm">
                  <div className="flex min-w-0 items-center gap-2 text-secondary">
                    <MapPin size={16} color="var(--link)" /><strong className="text-ink">{code}</strong>
                    <span>{circuit?.towns.join(' · ')}</span>
                  </div>
                  {!!latest?.post && <OriginalNotice post={latest.post}>Ver aviso original</OriginalNotice>}
                </div>
                {circuit?.description && <p className="mt-3 text-sm leading-relaxed text-secondary">{circuit.description}</p>}
              </article>
              {advisories.length > 0 && (
                <aside aria-label="Avisos operativos" className="rounded-md border border-ring bg-primary-soft p-3 text-sm text-secondary">
                  <ul className="space-y-2">{advisories.map(item => <li key={item.label}><OriginalNotice post={item.post}>{item.label}</OriginalNotice></li>)}</ul>
                </aside>
              )}
              <History events={events} coverage={feed?.coverage.to ?? 0} />
            </>
          ) : (
            <section className="card flex min-h-[240px] flex-col items-start justify-center gap-3">
              <span className="grid size-12 place-items-center rounded-md bg-primary-soft text-link"><Activity size={23} color="currentColor" /></span>
              <h2 className="card-title text-xl">{ready ? 'Elige tu circuito' : 'Cargando Luz Habana…'}</h2>
              <p className="max-w-md text-sm leading-relaxed text-secondary">Consulta el último aviso eléctrico y el historial de tu zona.</p>
              {ready && <SearchAction onClick={() => setDialog('search')} primary />}
            </section>
          )}
        </div>
        <aside className="grid min-w-0 gap-4">
          <section className="card" aria-labelledby="favorites-title">
            <div className="card-header">
              <h2 className="card-title inline-flex items-center gap-2" id="favorites-title"><Star size={17} color="var(--link)" /> Mis circuitos</h2>
            </div>
            {Object.keys(preferences.favorites).length === 0 ? (
              <p className="text-sm leading-relaxed text-muted">Guarda los circuitos que revisas a menudo, como casa o trabajo.</p>
            ) : (
              <ul className="divide-y divide-border">
                {Object.entries(preferences.favorites).map(([item, name]) => (
                  <li key={item}>
                    <button className="flex min-h-12 w-full items-center gap-2 rounded-sm px-1 py-2 text-left hover:bg-subtle" type="button" onClick={() => choose(item)}>
                      <span className="min-w-0 flex-1 break-words text-sm font-semibold text-ink">{name ? name + ' · ' : ''}{item}</span>
                      <Badge state={eventsFor(item).at(-1)?.state ?? 'unknown'} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="card" aria-labelledby="notices-title">
            <div className="card-header">
              <h2 className="card-title inline-flex items-center gap-2" id="notices-title"><Bell size={17} color="var(--link)" /> Avisos del circuito</h2>
            </div>
            {events.length === 0 ? <p className="text-sm text-muted">Los cambios reportados aparecerán aquí.</p> : (
              <ul className="divide-y divide-border">
                {events.slice(-6).reverse().map(event => (
                  <li key={event.at} className="py-2 text-sm">
                    <OriginalNotice post={event.post}>{labels[event.state]}</OriginalNotice>
                    <p className="mt-0.5 break-words text-xs leading-relaxed text-muted">{dateFormat.format(event.seen)}{event.why && ' · ' + event.why}</p>
                  </li>
                ))}
              </ul>
            )}
            <a href={TELEGRAM} className="mt-4 inline-block text-sm text-link underline" target="_blank" rel="noopener noreferrer">Canal de la Empresa Eléctrica</a>
          </section>
        </aside>
      </div>
      {dialog === 'search' && <CircuitSearch close={() => setDialog(null)} onChoose={choose} />}
      {dialog === 'favorite' && code && <FavoriteForm code={code} close={() => setDialog(null)} />}
    </>
  );
}
