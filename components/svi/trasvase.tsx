'use client';

import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { createClient } from '@/lib/supabase/browser';
import { resumenEscena, type Escena, type NodoEscena } from '@/lib/escena-trasvase';

// Vista previa del trasvase (migracion-svi, operaciones-animadas.md). Es un esquema explicativo:
// no registra nada, no prueba que la operación vaya a salir bien y no representa cuánto tarda.
// El movimiento es CSS (.svi-trasvase-*); con «reducir movimiento» se ve el resultado quieto.

type Fase = 'antes' | 'corriendo' | 'despues';
const DURACION = 1500;
const fmt = (n: number | null) => (n == null ? '—' : n.toLocaleString('es-AR', { maximumFractionDigits: 2 }));

function forma(tipo: string | null) {
  if (tipo === 'barrica') return 'rounded-[45%/30%]';
  if (tipo === 'pileta') return 'rounded-md';
  return 'rounded-t-[1.25rem] rounded-b-lg'; // tanque y el resto
}

function Vasija({ n, fase, lado }: { n: NodoEscena; fase: Fase; lado: 'origen' | 'destino' }) {
  const pct = fase === 'antes' ? n.pctAntes : n.pctDespues;
  return (
    <figure className="flex min-w-0 flex-col items-center gap-1.5">
      <div className={`relative h-24 w-20 overflow-hidden border-2 border-muted-foreground/60 bg-muted sm:h-28 sm:w-24 ${forma(n.tipo)}`} aria-hidden>
        {pct != null && (
          <div className="svi-trasvase-nivel absolute inset-x-0 bottom-0 bg-primary/55" style={{ height: `${Math.max(0, Math.min(100, pct))}%` }} />
        )}
        <span className="absolute inset-x-0 top-1.5 text-center text-xs font-semibold text-foreground">{n.codigo}</span>
      </div>
      <figcaption className="text-center text-xs leading-tight">
        <span className="block font-medium tabular-nums text-foreground">{fmt(n.antes)} → {fmt(n.despues)} L</span>
        <span className="block tabular-nums text-muted-foreground">{lado === 'origen' ? 'sale' : 'entra'} {fmt(n.litros)} L{n.pctDespues != null ? ` · queda al ${fmt(n.pctDespues)} %` : ''}</span>
      </figcaption>
    </figure>
  );
}

function Mangueras({ origenes, destinos, fase }: { origenes: number; destinos: number; fase: Fase }) {
  const x = (i: number, n: number) => ((i + 0.5) / n) * 100;
  const caminos: string[] = [];
  for (let i = 0; i < origenes; i++) for (let j = 0; j < destinos; j++) {
    const a = x(i, origenes), b = x(j, destinos);
    caminos.push(`M${a},0 C${a},12 ${b},12 ${b},24`);
  }
  return (
    <svg viewBox="0 0 100 24" preserveAspectRatio="none" className="h-12 w-full" aria-hidden>
      {caminos.map((d, k) => (
        <g key={k}>
          <path d={d} fill="none" stroke="oklch(var(--muted-foreground) / 0.35)" strokeWidth={6} vectorEffect="non-scaling-stroke" strokeLinecap="round" />
          <path d={d} fill="none" stroke="oklch(var(--primary))" strokeWidth={3} vectorEffect="non-scaling-stroke" strokeLinecap="round"
            className={fase === 'corriendo' ? 'svi-trasvase-flujo' : ''} opacity={fase === 'antes' ? 0 : 1} strokeDasharray="6 8" />
        </g>
      ))}
    </svg>
  );
}

/** Escena de origen(es) → destino(s). `rotulo` distingue la vista previa de la repetición de lo registrado. */
export function EscenaTrasvase({ escena, rotulo, auto = false }: { escena: Escena; rotulo: string; auto?: boolean }) {
  const [fase, setFase] = useState<Fase>('antes');
  const reloj = useRef<ReturnType<typeof setTimeout> | null>(null);
  const puede = escena.estado === 'ok';

  const detener = () => { if (reloj.current) clearTimeout(reloj.current); reloj.current = null; };
  const reproducir = () => {
    detener();
    setFase('antes');
    // dos cuadros para que el navegador pinte el nivel de antes y la transición arranque desde ahí
    requestAnimationFrame(() => requestAnimationFrame(() => {
      setFase('corriendo');
      reloj.current = setTimeout(() => setFase('despues'), DURACION);
    }));
  };
  useEffect(() => { if (auto && puede) reproducir(); return detener; }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (escena.estado === 'vacia') {
    return <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-sm text-muted-foreground">{resumenEscena(escena)}</p>;
  }
  return (
    <section className="rounded-xl border border-border bg-card p-4" aria-label={rotulo}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">{rotulo}</span>
        {puede && (fase === 'corriendo'
          ? <button type="button" onClick={() => { detener(); setFase('despues'); }} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-border px-3 text-sm hover:bg-accent md:min-h-[36px]"><Pause className="h-4 w-4" aria-hidden />Detener</button>
          : <button type="button" onClick={reproducir} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground hover:opacity-90 md:min-h-[36px]">
              {fase === 'antes' ? <><Play className="h-4 w-4" aria-hidden />Ver cómo queda</> : <><RotateCcw className="h-4 w-4" aria-hidden />Volver a ver</>}
            </button>)}
      </div>

      <div className="flex flex-wrap justify-around gap-3">{escena.origenes.map((n) => <Vasija key={n.id} n={n} fase={fase} lado="origen" />)}</div>
      <Mangueras origenes={escena.origenes.length} destinos={escena.destinos.length} fase={fase} />
      <div className="flex flex-wrap justify-around gap-3">{escena.destinos.map((n) => <Vasija key={n.id} n={n} fase={fase} lado="destino" />)}</div>

      {escena.aportes.length > 1 && (
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {escena.aportes.map((a, i) => <li key={i} className="tabular-nums"><b className="font-medium text-foreground">{a.lote}</b> ({a.vasija}): {fmt(a.litros)} L · {fmt(a.pct)} %</li>)}
        </ul>
      )}
      <p className={`mt-3 text-sm ${puede ? 'text-muted-foreground' : 'font-medium text-destructive'}`} aria-live="polite">{resumenEscena(escena)}</p>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// Repetición después de guardar: el formulario deja la escena en sessionStorage con su id_cliente.
// Acá se muestra SOLO si la base confirma que ese movimiento existe (movimientos_vino por id_cliente,
// lectura permitida por RLS a quien ve la bodega). Si no está, no se muestra nada.
const CLAVE = 'svi-trasvase-ultimo';
const VIGENCIA_MS = 10 * 60 * 1000;
type Guardada = { id_cliente: string; escena: Escena; t: number };

export function guardarEscenaParaRepetir(id_cliente: string, escena: Escena) {
  try {
    if (escena.estado !== 'ok') { sessionStorage.removeItem(CLAVE); return; }
    sessionStorage.setItem(CLAVE, JSON.stringify({ id_cliente, escena, t: Date.now() } satisfies Guardada));
  } catch { /* sin almacenamiento: no hay repetición */ }
}

export function RepeticionTrasvase() {
  const [datos, setDatos] = useState<{ escena: Escena; numero: number; estado: string } | null>(null);
  useEffect(() => {
    let g: Guardada | null = null;
    try { g = JSON.parse(sessionStorage.getItem(CLAVE) ?? 'null'); } catch { g = null; }
    if (!g || Date.now() - g.t > VIGENCIA_MS || !new URLSearchParams(location.search).get('ok')) return;
    const guardada = g;
    createClient().from('movimientos_vino').select('numero,estado').eq('id_cliente', guardada.id_cliente).maybeSingle()
      .then(({ data }) => {
        sessionStorage.removeItem(CLAVE); // una sola vez
        if (data && data.estado !== 'anulado') setDatos({ escena: guardada.escena, numero: data.numero, estado: data.estado });
      });
  }, []);
  if (!datos) return null;
  const rotulo = `Operación registrada · Nº ${datos.numero}${datos.estado === 'pendiente' ? ' · pendiente de confirmación' : ''} · representación visual`;
  return <div className="mb-5"><EscenaTrasvase escena={datos.escena} rotulo={rotulo} auto /></div>;
}
