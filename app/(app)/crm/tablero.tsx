'use client';

import Link from 'next/link';
import { useOptimistic, useRef, useState, useTransition } from 'react';
import { moverOportunidad } from '../acciones';

export type TarjetaCrm = {
  id: string;
  titulo: string;
  cuenta: string | null;
  etapa_id: string;
  monto: number | null;
  ponderado: number | null;
  cierre: string | null;
  responsable: string | null;
  dias: number | null;
  tarea: string | null;
};
export type EtapaCrm = { id: string; nombre: string; tipo: 'abierta' | 'ganada' | 'perdida'; probabilidad: number | null };

const pesos = (n: number) => n.toLocaleString('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });
const fecha = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: '2-digit' });

// Tablero de oportunidades: se arrastra una tarjeta a otra etapa (PC) o se usa «Mover a…» (celular y teclado).
// El cambio lo hace la misma acción moverOportunidad; la base valida y registra el historial.
export function TableroCrm({ columnas, cerradas, items, volver, hoy }: { columnas: EtapaCrm[]; cerradas: EtapaCrm[]; items: TarjetaCrm[]; volver: string; hoy: string }) {
  const [, empezar] = useTransition();
  const [lista, mover] = useOptimistic(items, (xs, m: { id: string; etapa: string }) =>
    cerradas.some((e) => e.id === m.etapa) ? xs.filter((x) => x.id !== m.id) : xs.map((x) => (x.id === m.id ? { ...x, etapa_id: m.etapa } : x)),
  );
  const [arrastrando, setArrastrando] = useState<string | null>(null);
  const [sobre, setSobre] = useState<string | null>(null);
  const [perdida, setPerdida] = useState<{ id: string; etapa: string; titulo: string } | null>(null);
  const dialogo = useRef<HTMLDialogElement>(null);
  const todas = [...columnas, ...cerradas];

  function enviar(id: string, etapa: string, motivo?: string) {
    const actual = lista.find((x) => x.id === id);
    if (!actual || actual.etapa_id === etapa) return;
    const f = new FormData();
    f.set('id', id);
    f.set('etapa_id', etapa);
    f.set('volver', volver);
    if (motivo) f.set('motivo_perdida', motivo);
    empezar(async () => {
      mover({ id, etapa });
      await moverOportunidad(f);
    });
  }

  function soltar(id: string, etapa: string) {
    const e = todas.find((x) => x.id === etapa);
    const o = lista.find((x) => x.id === id);
    if (!e || !o) return;
    if (e.tipo === 'perdida') {
      setPerdida({ id, etapa, titulo: o.titulo });
      dialogo.current?.showModal();
    } else enviar(id, etapa);
  }

  const zona = (etapa: string) => ({
    onDragOver: (ev: React.DragEvent) => {
      if (!arrastrando) return;
      ev.preventDefault();
      ev.dataTransfer.dropEffect = 'move';
      if (sobre !== etapa) setSobre(etapa);
    },
    onDragLeave: (ev: React.DragEvent) => {
      if (!(ev.currentTarget as HTMLElement).contains(ev.relatedTarget as Node)) setSobre((s) => (s === etapa ? null : s));
    },
    onDrop: (ev: React.DragEvent) => {
      ev.preventDefault();
      const id = ev.dataTransfer.getData('text/plain') || arrastrando;
      setSobre(null);
      setArrastrando(null);
      if (id) soltar(id, etapa);
    },
  });

  return (
    <>
      <div className="mb-3 flex gap-3 overflow-x-auto pb-2">
        {columnas.map((e) => {
          const xs = lista.filter((o) => o.etapa_id === e.id);
          const total = xs.reduce((s, o) => s + Number(o.monto ?? 0), 0);
          return (
            <section
              key={e.id}
              aria-label={`Etapa ${e.nombre}`}
              {...zona(e.id)}
              className={`w-64 shrink-0 rounded-xl border p-2 transition-colors ${sobre === e.id ? 'border-primary bg-accent' : 'border-border bg-muted'}`}
            >
              <div className="mb-2 flex items-baseline justify-between gap-2 px-1">
                <span className="text-xs font-semibold uppercase tracking-wide text-foreground">{e.nombre}</span>
                <span className="text-xs text-muted-foreground">{xs.length} · {pesos(total)}</span>
              </div>
              <div className="min-h-16 space-y-2">
                {xs.map((o) => (
                  <article
                    key={o.id}
                    draggable
                    onDragStart={(ev) => {
                      ev.dataTransfer.setData('text/plain', o.id);
                      ev.dataTransfer.effectAllowed = 'move';
                      setArrastrando(o.id);
                    }}
                    onDragEnd={() => {
                      setArrastrando(null);
                      setSobre(null);
                    }}
                    className={`group rounded-lg border border-border bg-card p-2 text-sm shadow-sm transition hover:border-primary/40 md:cursor-grab md:active:cursor-grabbing ${arrastrando === o.id ? 'opacity-50' : ''}`}
                  >
                    <Link href={`/crm/oportunidades/${o.id}`} draggable={false} className="block">
                      <div className="font-medium text-foreground">{o.titulo}</div>
                      <div className="text-xs text-muted-foreground">{o.cuenta}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-1 text-xs">
                        {o.monto != null && <span className="font-medium">{pesos(o.monto)}</span>}
                        {o.cierre && <span className={o.cierre < hoy ? 'text-destructive' : 'text-muted-foreground'}>· cierre {fecha(o.cierre)}</span>}
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {o.responsable} · {o.dias ?? 0} días en la etapa
                        {o.tarea && <> · tarea {fecha(o.tarea)}</>}
                      </div>
                      {!o.tarea && <span className="mt-1 inline-flex rounded-full border border-warning/40 bg-warning/15 px-2 py-0.5 text-[11px] font-medium text-warning-foreground">Sin próximo paso</span>}
                    </Link>
                    <label className="mt-2 block md:sr-only md:group-focus-within:not-sr-only">
                      <span className="sr-only">Mover «{o.titulo}» a otra etapa</span>
                      <select
                        value=""
                        onChange={(ev) => ev.target.value && soltar(o.id, ev.target.value)}
                        className="input h-9 w-full py-1 text-xs"
                      >
                        <option value="">Mover a…</option>
                        {todas.filter((x) => x.id !== e.id).map((x) => <option key={x.id} value={x.id}>{x.tipo === 'abierta' ? x.nombre : `${x.nombre} (cerrar)`}</option>)}
                      </select>
                    </label>
                  </article>
                ))}
                {!xs.length && <p className="px-1 py-4 text-center text-xs text-muted-foreground">{arrastrando ? 'Soltá acá' : '—'}</p>}
              </div>
            </section>
          );
        })}
      </div>

      {!!cerradas.length && (
        <div className={`mb-6 grid gap-3 sm:grid-cols-2 transition-opacity ${arrastrando ? 'opacity-100' : 'hidden md:grid md:opacity-60'}`}>
          {cerradas.map((e) => (
            <div
              key={e.id}
              {...zona(e.id)}
              className={`rounded-xl border-2 border-dashed p-3 text-center text-sm transition-colors ${
                sobre === e.id ? (e.tipo === 'ganada' ? 'border-success bg-success/15' : 'border-destructive bg-destructive/10') : 'border-border text-muted-foreground'
              }`}
            >
              Soltá acá para marcar <strong className="text-foreground">{e.nombre}</strong>
              {e.tipo === 'perdida' && <span className="block text-xs">Te pide el motivo</span>}
            </div>
          ))}
        </div>
      )}

      <dialog ref={dialogo} onClose={() => setPerdida(null)} className="w-[min(28rem,92vw)] rounded-xl border border-border bg-card p-0 text-foreground backdrop:bg-foreground/40">
        <form
          method="dialog"
          onSubmit={(ev) => {
            const motivo = String(new FormData(ev.currentTarget).get('motivo') ?? '').trim();
            if (perdida && motivo) enviar(perdida.id, perdida.etapa, motivo);
          }}
          className="space-y-3 p-5"
        >
          <h2 className="font-serif text-lg">Marcar como perdida</h2>
          <p className="text-sm text-muted-foreground">{perdida?.titulo}</p>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">Motivo *</span>
            <textarea name="motivo" required rows={3} className="input w-full py-2" autoFocus />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-sec" onClick={() => dialogo.current?.close()}>Cancelar</button>
            <button className="btn">Marcar perdida</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
