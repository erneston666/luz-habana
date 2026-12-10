import { useMemo, useState } from 'react';
import { ChevronRight } from './icons';
import { normalize } from '../data/model';
import { useData } from '../data/provider';
import { Badge, Modal } from './common';

export function CircuitSearch({ close, onChoose }: { close: () => void; onChoose: (code: string) => void }) {
  const [query, setQuery] = useState('');
  const { catalog, catalogStatus, eventsFor } = useData();
  const results = useMemo(() => {
    const search = normalize(query);
    const terms = search.split(/\s+/);
    return catalog.flatMap(item => {
      if (!search) return [{ item, score: 0 }];
      const code = normalize(item.code);
      if (code === search) return [{ item, score: 0 }];
      if (code.startsWith(search)) return [{ item, score: 1 }];
      const content = normalize([item.code, ...item.towns, ...item.aliases, item.description].join(' '));
      return terms.every(term => content.includes(term)) ? [{ item, score: 2 }] : [];
    }).sort((a, b) => a.score - b.score);
  }, [catalog, query]);
  return (
    <Modal title="Buscar circuito" close={close}>
      <label className="field-label" htmlFor="circuit-search">Código, municipio, calle o reparto</label>
      <input className="field" id="circuit-search" type="search" placeholder="Ej. L317 o Playa" maxLength={80}
        autoFocus value={query} onChange={event => setQuery(event.target.value)} />
      {!catalog.length && (
        <p role="status" className="mt-3 text-sm text-muted">
          {catalogStatus === 'loading' ? 'Cargando circuitos…' : 'No hay catálogo guardado. Conéctate y toca Actualizar.'}
        </p>
      )}
      {catalog.length > 0 && results.length === 0 && <p role="status" className="mt-3 text-sm text-muted">No encontramos coincidencias.</p>}
      <ul className="mt-3 divide-y divide-border">
        {results.slice(0, 20).map(({ item }) => (
          <li key={item.code}>
            <button type="button" className="flex min-h-12 w-full items-center gap-2 rounded-sm p-2 text-left hover:bg-subtle"
              onClick={() => onChoose(item.code)}>
              <span className="min-w-0 flex-1">
                <strong className="block text-sm text-ink">{item.code}</strong>
                <span className="block truncate text-xs text-muted">{item.towns.join(' · ')}</span>
                {query.trim() && <span className="block truncate text-xs text-secondary">{item.description}</span>}
              </span>
              <Badge state={eventsFor(item.code).at(-1)?.state ?? 'unknown'} />
              <ChevronRight size={15} color="var(--text-muted)" />
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
