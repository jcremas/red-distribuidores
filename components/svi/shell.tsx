'use client';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { RecordarListas } from './recordar-listas';
import { ConservarFormularios } from './conservar-formularios';
import { AvisarCambios } from './avisar-cambios';
import { Bell, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Plus, UserRound, X } from 'lucide-react';
import { iconoDe, iconoEspacio } from './iconos';
import { esPrueba, etiquetaEntorno, textoVersion, version } from '@/lib/version';
import { InterruptorTema } from './tema';
import { Paleta, type Resultado } from './paleta';

export type Item = { href: string; label: string; corto?: string };
export type Grupo = { titulo?: string; items: Item[] };
/** Un espacio de trabajo (Red de distribuidores, Bodega): su menú y su inicio. Activo según el prefijo de la ruta. */
export type Espacio = { id: string; titulo: string; corto: string; inicio: string; prefijo?: string; prefijos?: string[]; grupos: Grupo[]; registrar: Item[]; abajo?: Item[] };


/** Cáscara 3.0. PC (≥ 1024): barra lateral con etiquetas, colapsable. Tablet (768–1023): barra lateral compacta con iconos.
 *  Celular (< 768): barra inferior (accesos del espacio + Más con todas las secciones, el cambio de espacio y el tema)
 *  y Registrar flotante. Arriba siempre: buscador (Ctrl+K), alarmas y tema. */
export function Shell({ espacios, nombre, sub, salir, buscar, alarmas, cuenta = '/cuenta', ruta, extra, children }: {
  espacios: Espacio[]; nombre: string; sub: string; salir: () => Promise<void>; buscar: (q: string) => Promise<Resultado[]>;
  alarmas?: { cantidad: number; href: string }; cuenta?: string; /** Solo para la prueba visual: ruta a simular. */ ruta?: string;
  /** Algo fijo en el encabezado (p. ej. el carrito del portal). */ extra?: React.ReactNode; children: React.ReactNode;
}) {
  const actual = usePathname();
  const path = ruta ?? actual;
  const coincide = (e: Espacio) => [e.prefijo, ...(e.prefijos ?? [])].some((p) => p && (path === p || path.startsWith(p + '/')));
  const espacio = espacios.find(coincide) ?? espacios.find((e) => !e.prefijo && !e.prefijos?.length) ?? espacios[0];
  const [colapsada, setColapsada] = useState(false);
  const [movil, setMovil] = useState(false);
  const [registrar, setRegistrar] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  const cajaMovil = useRef<HTMLDivElement>(null);
  // Explicación flotante de la barra compacta (fija a la ventana: el menú con scroll no la recorta).
  const [tip, setTip] = useState<{ texto: string; detalle?: string; top: number; left: number } | null>(null);
  const conTip = (texto: string, detalle?: string) => ({
    onMouseEnter: (e: React.SyntheticEvent<HTMLElement>) => { const r = e.currentTarget.getBoundingClientRect(); setTip({ texto, detalle, top: r.top + r.height / 2, left: r.right + 10 }); },
    onFocus: (e: React.SyntheticEvent<HTMLElement>) => { const r = e.currentTarget.getBoundingClientRect(); setTip({ texto, detalle, top: r.top + r.height / 2, left: r.right + 10 }); },
    onMouseLeave: () => setTip(null), onBlur: () => setTip(null),
  });

  useEffect(() => { try { setColapsada(localStorage.getItem('svi-barra') === 'colapsada'); } catch {} }, []);
  useEffect(() => { setMovil(false); setRegistrar(false); setTip(null); }, [path]);
  useEffect(() => {
    const fuera = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!caja.current?.contains(t) && !cajaMovil.current?.contains(t)) setRegistrar(false);
    };
    document.addEventListener('mousedown', fuera);
    return () => document.removeEventListener('mousedown', fuera);
  }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setMovil(false); setRegistrar(false); } };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, []);
  const colapsar = () => { setTip(null); const n = !colapsada; setColapsada(n); try { localStorage.setItem('svi-barra', n ? 'colapsada' : 'abierta'); } catch {} };

  const todos = espacio.grupos.flatMap((g) => g.items);
  const activoHref = todos
    .filter((i) => (i.href === '/' || i.href === '/cliente' ? path === i.href : path === i.href || path.startsWith(i.href + '/')))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const pantallas: Resultado[] = espacios.flatMap((e) => e.grupos.flatMap((g) => g.items.map((i) => ({ href: i.href, titulo: i.label, detalle: e.corto, grupo: 'Pantalla' }))));

  const barra = (compacta: boolean) => {
    const t = (texto: string, detalle?: string) => (compacta ? conTip(texto, detalle) : {});
    return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className={`flex items-center gap-2.5 pb-3 pt-5 ${compacta ? 'justify-center px-2' : 'px-4'}`}>
        <Link href={espacio.inicio} aria-label={compacta ? `Sistema Vitivinícola Integral · ${espacio.titulo}` : undefined} {...t('Sistema Vitivinícola Integral', espacio.titulo)}
          className="flex min-w-0 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
          <Image src="/logo-descomunal.png" alt="Descomunal" width={34} height={34} priority className="shrink-0 rounded-lg" />
          {!compacta && (
            <span className="min-w-0 leading-tight">
              <span className="block font-display text-[17px] font-semibold">Sistema Vitivinícola</span>
              <span className="block text-[9px] font-semibold uppercase tracking-[0.22em] text-gold">Integral · {version.numero ? `v${version.numero}` : ''}</span>
            </span>
          )}
        </Link>
      </div>
      {espacios.length > 1 && (
        <nav aria-label="Espacio de trabajo"
          className={compacta ? 'mx-2 mb-3 flex flex-col gap-1 rounded-lg bg-sidebar-foreground/5 p-1' : `mx-3 mb-3 grid ${espacios.length > 2 ? 'grid-cols-3' : 'grid-cols-2'} gap-1 rounded-lg bg-sidebar-foreground/5 p-1 text-xs`}>
          {espacios.map((e) => {
            const I = iconoEspacio(e.id);
            const act = e.id === espacio.id;
            return (
              <Link key={e.id} href={e.inicio} aria-current={act ? 'true' : undefined} aria-label={compacta ? `Espacio ${e.titulo}` : undefined} {...t(e.titulo, act ? 'Espacio actual' : 'Cambiar de espacio')}
                className={`flex items-center justify-center gap-1 rounded-md font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold ${compacta ? 'h-9' : 'min-h-[32px] px-1 py-1.5'} ${act ? 'bg-gold text-sidebar' : 'text-sidebar-muted hover:bg-sidebar-foreground/10 hover:text-sidebar-foreground'}`}>
                {compacta ? <I className="h-[18px] w-[18px]" aria-hidden /> : e.corto}
              </Link>
            );
          })}
        </nav>
      )}
      {esPrueba && (compacta
        ? <span className="mx-2 mb-2 rounded bg-gold py-0.5 text-center text-[9px] font-bold uppercase text-sidebar" title={etiquetaEntorno}>Prueba</span>
        : <span className="mx-3 mb-2 rounded bg-gold px-2 py-0.5 text-center text-[10px] font-bold uppercase text-sidebar">{etiquetaEntorno}{version.pr && ` · PR #${version.pr}`}</span>)}
      <nav className={`min-h-0 flex-1 overflow-y-auto pb-4 [scrollbar-width:thin] ${compacta ? 'px-2' : 'px-3'}`} aria-label="Menú principal" onScroll={() => setTip(null)}>
        {espacio.grupos.map((g, gi) => (
          <div key={g.titulo ?? gi} className="mb-2" role="group" aria-label={g.titulo}>
            {g.titulo && !compacta && <div className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-sidebar-tenue">{g.titulo}</div>}
            {g.titulo && compacta && <div className="mx-2 my-2 border-t border-sidebar-foreground/15" aria-hidden />}
            {g.items.map((i) => {
              const activo = i.href === activoHref;
              const I = iconoDe(i.href);
              return (
                <Link key={i.href} href={i.href} aria-current={activo ? 'page' : undefined} aria-label={compacta ? i.label : undefined} {...t(i.label, g.titulo)}
                  className={`relative flex min-h-[36px] items-center gap-2.5 rounded-lg py-[7px] text-[13.5px] leading-snug transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold ${compacta ? 'justify-center px-0' : 'px-3'} ${activo ? 'bg-sidebar-foreground/10 font-medium text-sidebar-foreground before:absolute before:left-0 before:top-1.5 before:h-[calc(100%-12px)] before:w-[3px] before:rounded-full before:bg-gold' : 'text-sidebar-muted hover:bg-sidebar-foreground/5 hover:text-sidebar-foreground'}`}>
                  <I className={`h-[18px] w-[18px] shrink-0 ${activo ? 'text-gold' : ''}`} aria-hidden />
                  {!compacta && <span className="min-w-0 break-words">{i.label}</span>}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      <div className={`border-t border-sidebar-foreground/10 ${compacta ? 'p-2' : 'p-3'}`}>
        {compacta ? (
          <div className="flex flex-col items-center gap-1">
            <Link href={cuenta} aria-label={`Mi usuario: ${nombre}`} {...t(nombre, `${sub} · Mi usuario`)} className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-sidebar-muted hover:bg-sidebar-foreground/10 hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"><UserRound className="h-[18px] w-[18px]" aria-hidden /></Link>
            <form action={salir}><button aria-label="Salir" {...t('Salir')} className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-sidebar-muted hover:bg-sidebar-foreground/10 hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"><LogOut className="h-[18px] w-[18px]" aria-hidden /></button></form>
          </div>
        ) : (
          <div className="mb-2 rounded-lg bg-sidebar-foreground/5 px-3 py-2">
            <div className="truncate text-sm font-medium" title={nombre}>{nombre}</div>
            <div className="truncate text-xs text-sidebar-tenue" title={sub}>{sub}</div>
            <div className="mt-1.5 flex gap-3 text-xs">
              <Link href={cuenta} className="inline-flex items-center gap-1 text-sidebar-muted hover:text-sidebar-foreground"><UserRound className="h-3.5 w-3.5" aria-hidden />Mi usuario</Link>
              <form action={salir}><button className="inline-flex items-center gap-1 text-sidebar-muted hover:text-sidebar-foreground"><LogOut className="h-3.5 w-3.5" aria-hidden />Salir</button></form>
            </div>
          </div>
        )}
        <button type="button" onClick={colapsar} aria-label={compacta ? 'Expandir la barra' : 'Colapsar la barra'} aria-expanded={!compacta} {...t('Expandir la barra')}
          className="mt-1 hidden w-full items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs text-sidebar-tenue hover:bg-sidebar-foreground/5 hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold lg:flex">
          {compacta ? <PanelLeftOpen className="h-[18px] w-[18px]" aria-hidden /> : <><PanelLeftClose className="h-4 w-4" aria-hidden /> Colapsar</>}
        </button>
        {!compacta && <div className="mt-1 truncate px-1 text-[9px] text-sidebar-tenue/80" title={version.fecha}>{textoVersion()}</div>}
      </div>
    </div>
    );
  };

  const inferior = (espacio.abajo ?? []).slice(0, 3);
  const menuRegistrar = (abajo: boolean) => (
    <div role="menu" className={abajo
      ? 'fixed inset-x-3 bottom-[calc(8.5rem+env(safe-area-inset-bottom))] z-50 max-h-[60vh] overflow-y-auto rounded-2xl border border-border bg-card py-2 text-foreground shadow-lift md:hidden'
      : 'absolute right-0 top-full z-50 mt-2 w-64 rounded-xl border border-border bg-card py-1.5 text-foreground shadow-lift'}>
      <div className="px-4 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Registrar</div>
      {espacio.registrar.map((i) => {
        const I = iconoDe(i.href);
        return (
          <Link key={i.href + i.label} role="menuitem" href={i.href} className="flex min-h-[44px] items-center gap-3 px-4 py-2 text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none">
            <I className="h-4 w-4 text-muted-foreground" aria-hidden />{i.label}
          </Link>
        );
      })}
    </div>
  );
  return (
    <div className="min-h-screen md:flex">
      <aside className="sticky top-0 hidden h-screen w-[68px] shrink-0 print:hidden md:block lg:hidden">{barra(true)}</aside>
      <aside className={`sticky top-0 hidden h-screen shrink-0 print:hidden lg:block ${colapsada ? 'w-[68px]' : 'w-[248px]'}`}>{barra(colapsada)}</aside>
      {movil && (
        <div className="fixed inset-0 z-50 print:hidden lg:hidden" role="dialog" aria-modal="true" aria-label="Todas las secciones">
          <div className="absolute inset-0 bg-[rgb(20_10_14/0.55)]" onClick={() => setMovil(false)} />
          <aside className="svi-panel absolute inset-y-0 left-0 w-80 max-w-[88vw]">{barra(false)}</aside>
          <button type="button" onClick={() => setMovil(false)} aria-label="Cerrar menú" className="absolute right-3 top-3 inline-flex h-11 w-11 items-center justify-center rounded-lg bg-card text-foreground"><X className="h-5 w-5" /></button>
        </div>
      )}
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-border bg-background/90 px-3 backdrop-blur print:hidden sm:px-6 md:h-16">
          <button type="button" onClick={() => setMovil(true)} aria-label="Abrir el menú" className="hidden h-11 w-11 items-center justify-center rounded-lg text-foreground hover:bg-accent md:inline-flex lg:hidden"><Menu className="h-5 w-5" /></button>
          <div className="min-w-0 flex-1"><Paleta pantallas={pantallas} buscar={buscar} /></div>
          {espacio.registrar.length > 0 && (
            <div ref={caja} className="relative hidden md:block">
              <button type="button" onClick={() => setRegistrar(!registrar)} aria-expanded={registrar} aria-haspopup="menu"
                className="inline-flex h-11 lg:h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <Plus className="h-4 w-4" aria-hidden />Registrar
              </button>
              {registrar && menuRegistrar(false)}
            </div>
          )}
          {alarmas && (
            <Link href={alarmas.href} aria-label={`Alarmas: ${alarmas.cantidad}`} title="Alarmas" className="relative inline-flex h-11 w-11 lg:h-10 lg:w-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground">
              <Bell className="h-[18px] w-[18px]" aria-hidden />
              {alarmas.cantidad > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-[18px] rounded-full bg-destructive px-1 text-center text-[10px] font-semibold leading-[18px] text-sidebar-foreground dark:text-sidebar">{alarmas.cantidad > 99 ? '99+' : alarmas.cantidad}</span>}
            </Link>
          )}
          {extra}
          <Suspense><RecordarListas /><ConservarFormularios /><AvisarCambios /></Suspense>
          <InterruptorTema />
        </header>
        <main className="mx-auto min-w-0 max-w-[1500px] p-4 pb-[calc(9rem+env(safe-area-inset-bottom))] sm:p-6 sm:pb-[calc(9rem+env(safe-area-inset-bottom))] md:pb-6 lg:p-8">{children}</main>
      </div>

      {tip && (
        <div role="tooltip" style={{ top: tip.top, left: tip.left }}
          className="pointer-events-none fixed z-[60] hidden max-w-[240px] -translate-y-1/2 rounded-lg border border-sidebar-foreground/15 bg-sidebar px-3 py-1.5 text-sidebar-foreground shadow-lift md:block">
          <div className="text-[13px] font-medium leading-snug">{tip.texto}</div>
          {tip.detalle && <div className="text-[11px] text-sidebar-tenue">{tip.detalle}</div>}
        </div>
      )}
      {/* Celular: Registrar flotante y barra inferior con Más */}
      {espacio.registrar.length > 0 && (
        <div className="print:hidden md:hidden">
          {registrar && <div className="fixed inset-0 z-40 bg-[rgb(20_10_14/0.35)]" />}
          <div ref={cajaMovil}>
          {registrar && menuRegistrar(true)}
          <button type="button" onClick={() => setRegistrar(!registrar)} aria-expanded={registrar} aria-haspopup="menu" aria-label="Registrar"
            className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 z-50 inline-flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lift transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/40">
            {registrar ? <X className="h-6 w-6" aria-hidden /> : <Plus className="h-6 w-6" aria-hidden />}
          </button>
          </div>
        </div>
      )}
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur print:hidden md:hidden" aria-label="Accesos rápidos">
        {inferior.map((i) => {
          const I = iconoDe(i.href);
          const activo = i.href === '/' || i.href === '/cliente' ? path === i.href : path === i.href || path.startsWith(i.href + '/');
          return (
            <Link key={i.href} href={i.href} aria-current={activo ? 'page' : undefined} className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 text-[11px] ${activo ? 'font-medium text-primary' : 'text-muted-foreground'}`}>
              <I className="h-5 w-5" aria-hidden /><span className="max-w-full truncate">{i.corto ?? i.label}</span>
            </Link>
          );
        })}
        {Array.from({ length: Math.max(0, 3 - inferior.length) }).map((_, k) => <span key={k} />)}
        <button type="button" onClick={() => setMovil(true)} aria-expanded={movil} className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] ${movil ? 'font-medium text-primary' : 'text-muted-foreground'}`}>
          <Menu className="h-5 w-5" aria-hidden />Más
        </button>
      </nav>
    </div>
  );
}
