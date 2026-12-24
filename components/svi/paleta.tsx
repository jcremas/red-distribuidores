'use client';
import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';
import { useEffect, useRef, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';

export type Resultado = { href: string; titulo: string; detalle?: string; grupo: string };

/** Buscador universal (Ctrl+K): pantallas del menú y, desde 2 letras, lotes, vasijas, pedidos y distribuidores. */
export function Paleta({ pantallas, buscar }: { pantallas: Resultado[]; buscar: (q: string) => Promise<Resultado[]> }) {
  const [abierta, setAbierta] = useState(false);
  const [q, setQ] = useState('');
  const [datos, setDatos] = useState<Resultado[]>([]);
  const [sel, setSel] = useState(0);
  const [buscando, empezar] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setAbierta((a) => !a); }
      if (e.key === 'Escape') setAbierta(false);
    };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, []);
  useEffect(() => { if (abierta) { setQ(''); setDatos([]); setSel(0); setTimeout(() => input.current?.focus(), 0); } }, [abierta]);
  useEffect(() => {
    const t = q.trim();
    if (t.length < 2) { setDatos([]); return; }
    const id = setTimeout(() => empezar(async () => setDatos(await buscar(t))), 200);
    return () => clearTimeout(id);
  }, [q, buscar]);

  const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const enMenu = q.trim() ? pantallas.filter((p) => norm(p.titulo).includes(norm(q.trim()))).slice(0, 6) : pantallas.slice(0, 6);
  const todos = [...datos, ...enMenu];
  const ir = (r: Resultado) => { setAbierta(false); router.push(r.href); };

  return (
    <>
      <button type="button" onClick={() => setAbierta(true)}
        className="flex h-9 w-full max-w-md items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm text-muted-foreground transition hover:border-foreground/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <Search className="h-4 w-4 shrink-0" aria-hidden />
        <span className="hidden truncate sm:inline">Buscar lotes, vasijas, pedidos, pantallas…</span>
        <span className="sm:hidden">Buscar</span>
        <kbd className="ml-auto hidden rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] sm:inline">Ctrl K</kbd>
      </button>
      {abierta && createPortal(
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-[rgb(20_10_14/0.55)] p-4 pt-[12vh]" onMouseDown={() => setAbierta(false)}>
          <div role="dialog" aria-modal="true" aria-label="Buscar" className="w-full max-w-xl overflow-hidden rounded-xl border border-border bg-card text-foreground shadow-lift" onMouseDown={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2 border-b border-border px-4">
              <Search className="h-4 w-4 text-muted-foreground" aria-hidden />
              <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setSel(0); }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, todos.length - 1)); }
                  if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
                  if (e.key === 'Enter' && todos[sel]) ir(todos[sel]);
                }}
                placeholder="Escribí un lote, una vasija, un pedido o una pantalla" aria-label="Buscar"
                className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
              {buscando && <span className="text-xs text-muted-foreground">Buscando…</span>}
            </div>
            <ul className="max-h-[50vh] overflow-y-auto py-2" role="listbox">
              {!todos.length && <li className="px-4 py-6 text-center text-sm text-muted-foreground">{q.trim().length < 2 ? 'Escribí al menos 2 letras.' : 'Sin resultados.'}</li>}
              {todos.map((r, i) => (
                <li key={r.grupo + r.href + i} role="option" aria-selected={i === sel}>
                  <button type="button" onMouseEnter={() => setSel(i)} onClick={() => ir(r)}
                    className={`flex w-full items-center gap-3 px-4 py-2 text-left text-sm ${i === sel ? 'bg-accent' : ''}`}>
                    <span className="w-24 shrink-0 text-[10px] font-medium uppercase tracking-[0.1em] text-muted-foreground">{r.grupo}</span>
                    <span className="min-w-0 flex-1 truncate font-medium">{r.titulo}</span>
                    {r.detalle && <span className="shrink-0 truncate text-xs text-muted-foreground">{r.detalle}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
