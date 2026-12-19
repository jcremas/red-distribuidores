'use client';

import { useMemo, useState } from 'react';

// ---------------------------------------------------------------------
// Composición de un lote (varietal, añada, origen, %)
// ---------------------------------------------------------------------
type Comp = { varietal: string; anada: string; origen: string; pct: string };

export function ComposicionEditor({ inicial = [], nombre = 'composicion' }: { inicial?: Comp[]; nombre?: string }) {
  const [filas, setFilas] = useState<Comp[]>(inicial.length ? inicial : [{ varietal: '', anada: String(new Date().getFullYear()), origen: '', pct: '100' }]);
  const set = (i: number, p: Partial<Comp>) => setFilas((fs) => fs.map((f, j) => (j === i ? { ...f, ...p } : f)));
  const suma = filas.filter((f) => f.varietal.trim()).reduce((s, f) => s + Number(f.pct || 0), 0);
  return (
    <div>
      <input type="hidden" name={nombre} value={JSON.stringify(filas)} />
      <div className="space-y-2">
        {filas.map((f, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <input value={f.varietal} onChange={(e) => set(i, { varietal: e.target.value })} placeholder="Varietal (Malbec)" className="input w-44 py-1" list="varietales" />
            <input value={f.anada} onChange={(e) => set(i, { anada: e.target.value })} placeholder="Añada" type="number" className="input w-24 py-1" />
            <input value={f.origen} onChange={(e) => set(i, { origen: e.target.value })} placeholder="Origen (zona, IG, finca)" className="input w-56 py-1" />
            <input value={f.pct} onChange={(e) => set(i, { pct: e.target.value })} placeholder="%" type="number" step="0.1" className="input w-20 py-1" />
            <span className="text-xs text-neutral-500">%</span>
            {filas.length > 1 && (
              <button type="button" className="text-xs text-red-700" onClick={() => setFilas((fs) => fs.filter((_, j) => j !== i))}>Quitar</button>
            )}
          </div>
        ))}
      </div>
      <datalist id="varietales">
        {['Malbec', 'Cabernet Sauvignon', 'Cabernet Franc', 'Merlot', 'Syrah', 'Bonarda', 'Petit Verdot', 'Pinot Noir', 'Tempranillo', 'Chardonnay', 'Sauvignon Blanc', 'Torrontés', 'Semillón', 'Viognier', 'Pinot Grigio'].map((v) => <option key={v} value={v} />)}
      </datalist>
      <div className="mt-2 flex items-center gap-3 text-xs">
        <button type="button" className="link" onClick={() => setFilas((fs) => [...fs, { varietal: '', anada: fs[0]?.anada ?? '', origen: '', pct: '' }])}>+ Agregar varietal</button>
        <span className={Math.abs(suma - 100) > 0.5 && suma > 0 ? 'font-medium text-red-700' : 'text-neutral-500'}>Suma: {Math.round(suma * 10) / 10}%</span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// Renglones de un movimiento de vino
//   Salen: lote en vasija (de las existencias) + litros
//   Entran: vasija + litros (al mismo lote en un trasiego; al lote nuevo en ingreso/corte/división)
// ---------------------------------------------------------------------
export type ExistenciaOpcion = { lote_id: string; vasija_id: string; etiqueta: string; disponible: number; lote: string };
export type VasijaOpcion = { id: string; etiqueta: string; libre: number; operativa: boolean };

type Sale = { clave: string; litros: string };
type Entra = { vasija_id: string; litros: string };

const fmt = (n: number) => new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(n);

export function RenglonesVino({
  tipo,
  existencias,
  vasijas,
  vasijaInicial,
}: {
  tipo: string;
  existencias: ExistenciaOpcion[];
  vasijas: VasijaOpcion[];
  vasijaInicial?: string;
}) {
  const conSalidas = !['ingreso', 'saldo_inicial'].includes(tipo);
  const conEntradas = ['ingreso', 'saldo_inicial', 'trasiego', 'corte', 'division'].includes(tipo);
  const loteNuevo = ['ingreso', 'saldo_inicial', 'corte', 'division'].includes(tipo);
  const conSigno = tipo === 'ajuste';
  const sinLitros = tipo === 'tratamiento';

  const inicialSale = vasijaInicial ? existencias.find((e) => e.vasija_id === vasijaInicial) : undefined;
  const [sale, setSale] = useState<Sale[]>([{ clave: inicialSale ? `${inicialSale.lote_id}|${inicialSale.vasija_id}` : '', litros: '' }]);
  const [entra, setEntra] = useState<Entra[]>([{ vasija_id: '', litros: '' }]);
  const [idCliente] = useState(() => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Date.now() + Math.random())));

  const exPorClave = useMemo(() => new Map(existencias.map((e) => [`${e.lote_id}|${e.vasija_id}`, e])), [existencias]);
  const vasPorId = useMemo(() => new Map(vasijas.map((v) => [v.id, v])), [vasijas]);

  const totalSale = sale.reduce((s, x) => s + (x.clave ? Math.abs(Number(x.litros || 0)) : 0), 0);
  const totalEntra = entra.reduce((s, x) => s + (x.vasija_id ? Number(x.litros || 0) : 0), 0);
  const lotesSalen = [...new Set(sale.filter((s) => s.clave).map((s) => s.clave.split('|')[0]))];

  // trasiego: el vino entra al mismo lote (uno solo por trasiego)
  const items = [
    ...sale
      .filter((s) => s.clave && (sinLitros || Number(s.litros)))
      .map((s) => {
        const [lote_id, vasija_id] = s.clave.split('|');
        const n = sinLitros ? 0 : conSigno ? Number(s.litros) : -Math.abs(Number(s.litros));
        return { lote_id, vasija_id, litros: n };
      }),
    ...(conEntradas
      ? entra
          .filter((e) => e.vasija_id && Number(e.litros) > 0)
          .map((e) => (loteNuevo ? { lote: 'nuevo', vasija_id: e.vasija_id, litros: Number(e.litros) } : { lote_id: lotesSalen[0], vasija_id: e.vasija_id, litros: Number(e.litros) }))
      : []),
  ];

  const cuadra = !conSalidas || !conEntradas || Math.abs(totalSale - totalEntra) < 0.005;
  const avisoTrasiego = tipo === 'trasiego' && lotesSalen.length > 1;

  return (
    <div className="space-y-5">
      <input type="hidden" name="items" value={JSON.stringify(items)} />
      <input type="hidden" name="id_cliente" value={idCliente} />

      {conSalidas && (
        <div>
          <div className="mb-2 text-xs font-medium uppercase tracking-wide text-neutral-500">
            {tipo === 'tratamiento' ? 'Qué vino se trata' : tipo === 'ajuste' ? 'Qué se ajusta (+ suma, − resta)' : 'De dónde sale el vino'}
          </div>
          <div className="space-y-2">
            {sale.map((s, i) => {
              const ex = exPorClave.get(s.clave);
              const pasa = ex && !conSigno && Math.abs(Number(s.litros || 0)) > ex.disponible + 0.005;
              return (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <select value={s.clave} onChange={(e) => setSale((xs) => xs.map((x, j) => (j === i ? { ...x, clave: e.target.value } : x)))} className="input w-80 py-1">
                    <option value="">— Lote en vasija —</option>
                    {existencias.map((e) => (
                      <option key={`${e.lote_id}|${e.vasija_id}`} value={`${e.lote_id}|${e.vasija_id}`}>{e.etiqueta}</option>
                    ))}
                  </select>
                  {!sinLitros && (
                    <>
                      <input
                        type="number"
                        step="0.01"
                        value={s.litros}
                        onChange={(e) => setSale((xs) => xs.map((x, j) => (j === i ? { ...x, litros: e.target.value } : x)))}
                        placeholder={conSigno ? '± litros' : 'Litros'}
                        className="input w-32 py-1"
                      />
                      {ex && !conSigno && (
                        <button type="button" className="text-xs link" onClick={() => setSale((xs) => xs.map((x, j) => (j === i ? { ...x, litros: String(ex.disponible) } : x)))}>
                          Todo ({fmt(ex.disponible)} L)
                        </button>
                      )}
                    </>
                  )}
                  {pasa && <span className="text-xs font-medium text-red-700">Más de lo disponible</span>}
                  {sale.length > 1 && <button type="button" className="text-xs text-red-700" onClick={() => setSale((xs) => xs.filter((_, j) => j !== i))}>Quitar</button>}
                </div>
              );
            })}
          </div>
          <button type="button" className="mt-2 text-xs link" onClick={() => setSale((xs) => [...xs, { clave: '', litros: '' }])}>
            + Agregar {tipo === 'corte' ? 'otro lote de origen' : 'renglón'}
          </button>
        </div>
      )}

      {conEntradas && (
        <div>
          <div className="mb-2 text-xs font-medium uppercase tracking-wide text-neutral-500">{loteNuevo ? 'A qué vasijas entra el lote nuevo' : 'A dónde va'}</div>
          <div className="space-y-2">
            {entra.map((e, i) => {
              const v = vasPorId.get(e.vasija_id);
              const pasa = v && Number(e.litros || 0) > v.libre + 0.005;
              return (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <select value={e.vasija_id} onChange={(ev) => setEntra((xs) => xs.map((x, j) => (j === i ? { ...x, vasija_id: ev.target.value } : x)))} className="input w-80 py-1">
                    <option value="">— Vasija —</option>
                    {vasijas.map((v) => (
                      <option key={v.id} value={v.id} disabled={!v.operativa}>{v.etiqueta}</option>
                    ))}
                  </select>
                  <input type="number" step="0.01" min="0" value={e.litros} onChange={(ev) => setEntra((xs) => xs.map((x, j) => (j === i ? { ...x, litros: ev.target.value } : x)))} placeholder="Litros" className="input w-32 py-1" />
                  {conSalidas && i === 0 && totalSale > 0 && (
                    <button type="button" className="text-xs link" onClick={() => setEntra((xs) => xs.map((x, j) => (j === 0 ? { ...x, litros: String(Math.max(0, totalSale - xs.slice(1).reduce((s, y) => s + Number(y.litros || 0), 0))) } : x)))}>
                      Completar
                    </button>
                  )}
                  {pasa && <span className="text-xs font-medium text-red-700">No entra (libre {fmt(v!.libre)} L)</span>}
                  {entra.length > 1 && <button type="button" className="text-xs text-red-700" onClick={() => setEntra((xs) => xs.filter((_, j) => j !== i))}>Quitar</button>}
                </div>
              );
            })}
          </div>
          <button type="button" className="mt-2 text-xs link" onClick={() => setEntra((xs) => [...xs, { vasija_id: '', litros: '' }])}>+ Agregar vasija de destino</button>
        </div>
      )}

      <div className="flex flex-wrap gap-4 rounded-lg bg-neutral-50 px-3 py-2 text-sm tabular-nums">
        {conSalidas && !sinLitros && <span>Salen: <b>{fmt(totalSale)} L</b></span>}
        {conEntradas && <span>Entran: <b>{fmt(totalEntra)} L</b></span>}
        {!cuadra && <span className="font-medium text-red-700">Lo que sale y lo que entra tiene que coincidir (las pérdidas se cargan aparte como merma)</span>}
        {avisoTrasiego && <span className="font-medium text-red-700">Un trasiego mueve un solo lote: para juntar lotes usá Corte</span>}
      </div>
    </div>
  );
}
