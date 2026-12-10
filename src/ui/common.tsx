import { useEffect, useRef } from 'react';
import type { PropsWithChildren } from 'react';
import { Search, X } from './icons';
import { labels, TELEGRAM } from '../data/model';
import type { State } from '../data/model';

export function Badge({ state }: { state: State }) {
  return (
    <span className={'inline-flex min-h-7 shrink-0 items-center gap-1.5 rounded-full px-2 text-xs font-semibold state-' + state}>
      <span className={'size-2 rounded-full dot-' + state} aria-hidden="true" />
      {labels[state]}
    </span>
  );
}
export function OriginalNotice({ post, children }: PropsWithChildren<{ post?: number }>) {
  return post && Number.isSafeInteger(post)
    ? <a className="text-link underline" href={TELEGRAM + post} target="_blank" rel="noopener noreferrer">{children}</a>
    : <span>{children}</span>;
}

export function Modal({ title, close, children }: PropsWithChildren<{ title: string; close: () => void }>) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, []);
  return (
    <dialog ref={ref} aria-labelledby="dialog-title" onCancel={event => { event.preventDefault(); close(); }}
      className="m-auto max-h-[75dvh] w-[calc(100%-24px)] max-w-xl overflow-auto rounded-xl border border-border bg-surface p-4 text-ink shadow-float sm:p-6">
      <div className="card-header">
        <h2 className="card-title" id="dialog-title">{title}</h2>
        <button type="button" aria-label="Cerrar" className="secondary-action icon-action" onClick={close}><X size={17} color="currentColor" /></button>
      </div>
      {children}
    </dialog>
  );
}

export function SearchAction({ onClick, primary = false, label = 'Buscar circuito' }:
{ onClick: () => void; primary?: boolean; label?: string }) {
  return (
    <button type="button" className={primary ? 'primary-action' : 'secondary-action'} onClick={onClick}>
      <Search size={16} color="currentColor" /> {label}
    </button>
  );
}
