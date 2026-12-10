import type { PropsWithChildren } from 'react';
import { Link, usePathname } from 'expo-router';
import { Activity, Map, Moon, RefreshCw, Sun, Zap } from './icons';
import { View } from 'react-native';
import { dateFormat, timeFormat } from '../data/model';
import { useData } from '../data/provider';

const links = [
  { href: '/', label: 'Resumen', Icon: Activity, chip: 'bg-primary-soft text-link' },
  { href: '/mapa', label: 'Mapa', Icon: Map, chip: 'state-on' },
  { href: '/solar', label: 'Solar', Icon: Sun, chip: 'bg-primary-soft text-link' },
] as const;

function Navigation({ mobile = false }: { mobile?: boolean }) {
  const path = usePathname();
  return (
    <nav aria-label="Secciones" className={mobile
      ? 'tabbar fixed inset-x-0 bottom-0 z-30 grid grid-cols-3 border-t border-border bg-surface px-3 pt-2 lg:hidden'
      : 'hidden flex-col gap-1 lg:flex'}>
      {links.map(({ href, label, Icon, chip }) => {
        const active = path === href;
        return (
          <Link href={href} key={href} asChild>
            <a href={href} aria-current={active ? 'page' : undefined} className={[
              'flex min-h-12 items-center gap-3 rounded-md border px-2 text-sm font-semibold no-underline',
              mobile ? 'justify-center gap-1 px-1 max-[359px]:flex-col' : '',
              active ? 'border-ring bg-subtle text-link' : 'border-transparent text-secondary hover:bg-subtle',
            ].join(' ')}>
              <span className={'grid size-8 shrink-0 place-items-center rounded-sm ' + chip}>
                <Icon size={17} strokeWidth={1.85} color="currentColor" />
              </span>
              {label}
            </a>
          </Link>
        );
      })}
    </nav>
  );
}

export function Shell({ children }: PropsWithChildren) {
  const { feed, feedStatus, storageError, refreshing, refresh, dark, updatePreferences, ready } = useData();
  const isCurrent = feed?.fresh && Date.now() - feed.coverage.to < 30 * 60_000 && feedStatus === 'ready';
  const note = !feed
    ? feedStatus === 'error' ? 'Fuente no disponible. Intenta actualizar en unos minutos.' : 'Consultando los avisos de la Empresa Eléctrica…'
    : isCurrent ? 'Avisos consultados · ' + timeFormat.format(feed.checked) + ' · hora de La Habana'
    : (feedStatus === 'offline' ? 'Datos guardados · ' : 'Última cobertura · ') + dateFormat.format(feed.coverage.to);
  const ThemeIcon = dark ? Sun : Moon;

  return (
    <View className="min-h-screen bg-app">
      <div className="mx-auto grid min-h-screen max-w-[1500px] lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="hidden min-w-0 border-r border-border bg-sidebar px-5 pb-6 pt-8 lg:block">
          <Link href="/" className="mb-9 flex items-center gap-3 text-xl font-extrabold tracking-tight text-ink no-underline">
            <span className="grid size-10 place-items-center rounded-md bg-primary text-white"><Zap size={20} color="currentColor" /></span>
            Luz Habana
          </Link>
          <Navigation />
        </aside>
        <div className="safe-top min-w-0 px-4 pb-24 sm:px-6 lg:pb-8">
          <header className="sticky top-2 z-20 mx-auto flex min-h-[56px] max-w-[1200px] items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 shadow-float sm:px-4">
            <Link href="/" className="flex min-w-0 items-center gap-2 text-base font-extrabold tracking-tight text-ink no-underline">
              <span className="grid size-8 shrink-0 place-items-center rounded-sm bg-primary-soft text-link"><Zap size={17} color="currentColor" /></span>
              <span>Luz Habana</span>
            </Link>
            <div className="flex shrink-0 items-center gap-1 sm:gap-2">
              <button type="button" className="secondary-action" disabled={!ready || refreshing} onClick={() => void refresh()}>
                <RefreshCw size={16} color="currentColor" />
                Actualizar
              </button>
              <button type="button" className="secondary-action icon-action" title={dark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
                aria-label={dark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
                disabled={!ready} onClick={() => updatePreferences(old => ({ ...old, theme: dark ? 'light' : 'dark' }))}>
                <ThemeIcon size={17} color="currentColor" />
              </button>
            </div>
          </header>
          <main className="mx-auto mt-5 max-w-[1200px]">
            <div role="status" className="mb-5 flex items-start gap-2 text-sm text-muted">
              <span className={'mt-[7px] size-2 shrink-0 rounded-full ' + (isCurrent ? 'dot-on' : 'dot-unknown')} aria-hidden="true" />
              <span>{note}</span>
            </div>
            {storageError && <p role="status" className="mb-4 rounded-md bg-primary-soft p-3 text-sm text-secondary">Safari no pudo guardar los datos en este dispositivo.</p>}
            {children}
            <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-sm text-muted">
              <span>Proyecto independiente · <a href="https://hl.dmcaribe.com/" className="text-link underline" target="_blank" rel="noopener noreferrer">App Android de referencia</a></span>
              <a href="tel:18888" className="text-link underline">Averías · 18888</a>
            </footer>
          </main>
        </div>
      </div>
      <Navigation mobile />
    </View>
  );
}
