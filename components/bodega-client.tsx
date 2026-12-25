'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { armarEscena } from '@/lib/escena-trasvase';
import { EscenaTrasvase, guardarEscenaParaRepetir } from '@/components/svi/trasvase';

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
            <span className="text-xs text-muted-foreground">%</span>
            {filas.length > 1 && (
              <button type="button" className="text-xs text-destructive" onClick={() => setFilas((fs) => fs.filter((_, j) => j !== i))}>Quitar</button>
            )}
          </div>
        ))}
      </div>
      <datalist id="varietales">
        {['Malbec', 'Cabernet Sauvignon', 'Cabernet Franc', 'Merlot', 'Syrah', 'Bonarda', 'Petit Verdot', 'Pinot Noir', 'Tempranillo', 'Chardonnay', 'Sauvignon Blanc', 'Torrontés', 'Semillón', 'Viognier', 'Pinot Grigio'].map((v) => <option key={v} value={v} />)}
      </datalist>
      <div className="mt-2 flex items-center gap-3 text-xs">
        <button type="button" className="link" onClick={() => setFilas((fs) => [...fs, { varietal: '', anada: fs[0]?.anada ?? '', origen: '', pct: '' }])}>+ Agregar varietal</button>
        <span className={Math.abs(suma - 100) > 0.5 && suma > 0 ? 'font-medium text-destructive' : 'text-muted-foreground'}>Suma: {Math.round(suma * 10) / 10}%</span>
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
// codigo/tipo/capacidad/litros: solo para dibujar la vista previa del trasvase (opcionales)
export type VasijaOpcion = { id: string; etiqueta: string; libre: number; operativa: boolean; codigo?: string; tipo?: string | null; capacidad?: number | null; litros?: number | null };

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

  // Vista previa del trasvase (trasiego, corte, división): solo dibuja, no cambia lo que se envía
  const conEscena = ['trasiego', 'corte', 'division'].includes(tipo);
  const escena = useMemo(() => {
    if (!conEscena) return null;
    const datos = new Map(vasijas.map((v) => [v.id, { codigo: v.codigo ?? '?', tipo: v.tipo ?? null, capacidad: v.capacidad ?? null, litros: v.litros ?? null }]));
    return armarEscena(
      sale.filter((s) => s.clave).map((s) => ({ vasija_id: s.clave.split('|')[1], lote: exPorClave.get(s.clave)?.lote ?? '', litros: Math.abs(Number(s.litros || 0)) })),
      entra.filter((e) => e.vasija_id).map((e) => ({ vasija_id: e.vasija_id, litros: Number(e.litros || 0) })),
      datos,
    );
  }, [conEscena, sale, entra, vasijas, exPorClave]);
  // al enviar con señal, se guarda la escena para repetirla cuando la base confirme el registro
  const raiz = useRef<HTMLDivElement>(null);
  const escenaRef = useRef(escena);
  escenaRef.current = escena;
  useEffect(() => {
    const form = raiz.current?.closest('form');
    if (!form || !conEscena) return;
    const alEnviar = () => { if (navigator.onLine && escenaRef.current) guardarEscenaParaRepetir(idCliente, escenaRef.current); };
    form.addEventListener('submit', alEnviar);
    return () => form.removeEventListener('submit', alEnviar);
  }, [conEscena, idCliente]);

  return (
    <div ref={raiz} className="space-y-5">
      <input type="hidden" name="items" value={JSON.stringify(items)} />
      <input type="hidden" name="id_cliente" value={idCliente} />

      {conSalidas && (
        <div>
          <div className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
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
                  {pasa && <span className="text-xs font-medium text-destructive">Más de lo disponible</span>}
                  {sale.length > 1 && <button type="button" className="text-xs text-destructive" onClick={() => setSale((xs) => xs.filter((_, j) => j !== i))}>Quitar</button>}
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
          <div className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">{loteNuevo ? 'A qué vasijas entra el lote nuevo' : 'A dónde va'}</div>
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
                  {pasa && <span className="text-xs font-medium text-destructive">No entra (libre {fmt(v!.libre)} L)</span>}
                  {entra.length > 1 && <button type="button" className="text-xs text-destructive" onClick={() => setEntra((xs) => xs.filter((_, j) => j !== i))}>Quitar</button>}
                </div>
              );
            })}
          </div>
          <button type="button" className="mt-2 text-xs link" onClick={() => setEntra((xs) => [...xs, { vasija_id: '', litros: '' }])}>+ Agregar vasija de destino</button>
        </div>
      )}

      <div className="flex flex-wrap gap-4 rounded-lg bg-muted/50 px-3 py-2 text-sm tabular-nums">
        {conSalidas && !sinLitros && <span>Salen: <b>{fmt(totalSale)} L</b></span>}
        {conEntradas && <span>Entran: <b>{fmt(totalEntra)} L</b></span>}
        {!cuadra && <span className="font-medium text-destructive">Lo que sale y lo que entra tiene que coincidir (las pérdidas se cargan aparte como merma)</span>}
        {avisoTrasiego && <span className="font-medium text-destructive">Un trasiego mueve un solo lote: para juntar lotes usá Corte</span>}
      </div>
      {escena && <EscenaTrasvase key={escena.firma} escena={escena} rotulo="Vista previa · no registrada" />}
    </div>
  );
}

// ---------------------------------------------------------------------
// Vendimia: pesada (régimen → productor y acuerdo; neto en vivo)
// ---------------------------------------------------------------------
export type AcuerdoOpcion = { id: string; proveedor_id: string; etiqueta: string; tipo: 'compra' | 'elaboracion' };

export function DatosPesada({ productores, acuerdos }: { productores: { id: string; nombre: string }[]; acuerdos: AcuerdoOpcion[] }) {
  const [regimen, setRegimen] = useState('propio');
  const [prov, setProv] = useState('');
  const [bruto, setBruto] = useState('');
  const [tara, setTara] = useState('');
  const neto = Number(bruto.replace(',', '.') || 0) - Number(tara.replace(',', '.') || 0);
  const tipoAcuerdo = regimen === 'compra' ? 'compra' : 'elaboracion';
  const acs = acuerdos.filter((a) => a.proveedor_id === prov && a.tipo === tipoAcuerdo);
  return (
    <>
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-muted-foreground">De quién es la uva</span>
        <select name="regimen" value={regimen} onChange={(e) => setRegimen(e.target.value)} className="input w-full">
          <option value="propio">Propia (nuestros viñedos)</option>
          <option value="compra">Comprada (pasa a ser nuestra)</option>
          <option value="terceros">De un productor: elaboramos a su nombre</option>
        </select>
      </label>
      {regimen !== 'propio' && (
        <>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">Productor</span>
            <select name="proveedor_id" required value={prov} onChange={(e) => setProv(e.target.value)} className="input w-full">
              <option value="">— Elegí —</option>
              {productores.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">Acuerdo (opcional)</span>
            <select name="acuerdo_id" className="input w-full" disabled={!acs.length}>
              <option value="">{acs.length ? '— Sin acuerdo —' : 'No hay acuerdos de este productor'}</option>
              {acs.map((a) => <option key={a.id} value={a.id}>{a.etiqueta}</option>)}
            </select>
          </label>
        </>
      )}
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-muted-foreground">Peso bruto (kg)</span>
        <input name="bruto_kg" required inputMode="decimal" value={bruto} onChange={(e) => setBruto(e.target.value)} className="input w-full" />
      </label>
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-muted-foreground">Tara (kg)</span>
        <input name="tara_kg" inputMode="decimal" value={tara} onChange={(e) => setTara(e.target.value)} placeholder="0 si la báscula da el neto" className="input w-full" />
      </label>
      <div className="flex flex-col justify-end">
        <span className="mb-1 block text-xs font-medium text-muted-foreground">Neto</span>
        <span className={`py-2 text-lg font-semibold tabular-nums ${neto <= 0 && bruto ? 'text-destructive' : ''}`}>{bruto ? `${fmt(neto)} kg` : '—'}</span>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------
// Encubado: a qué vasijas va el mosto, con el rendimiento en vivo
// ---------------------------------------------------------------------
export function VasijasEncubado({ vasijas, kg }: { vasijas: VasijaOpcion[]; kg: number }) {
  const [filas, setFilas] = useState<Entra[]>([{ vasija_id: '', litros: '' }]);
  const [idCliente] = useState(() => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Date.now() + Math.random())));
  const vasPorId = useMemo(() => new Map(vasijas.map((v) => [v.id, v])), [vasijas]);
  const total = filas.reduce((s, x) => s + (x.vasija_id ? Number(x.litros || 0) : 0), 0);
  const rend = kg > 0 ? (total * 100) / kg : 0;
  const items = filas.filter((x) => x.vasija_id && Number(x.litros) > 0).map((x) => ({ vasija_id: x.vasija_id, litros: Number(x.litros) }));
  return (
    <div className="space-y-2">
      <input type="hidden" name="items" value={JSON.stringify(items)} />
      <input type="hidden" name="id_cliente" value={idCliente} />
      {filas.map((x, i) => {
        const v = vasPorId.get(x.vasija_id);
        const pasa = v && Number(x.litros || 0) > v.libre + 0.005;
        return (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <select value={x.vasija_id} onChange={(e) => setFilas((xs) => xs.map((y, j) => (j === i ? { ...y, vasija_id: e.target.value } : y)))} className="input w-80 py-1">
              <option value="">— Vasija —</option>
              {vasijas.filter((v) => v.operativa).map((v) => <option key={v.id} value={v.id}>{v.etiqueta}</option>)}
            </select>
            <input type="number" step="0.01" min="0" value={x.litros} onChange={(e) => setFilas((xs) => xs.map((y, j) => (j === i ? { ...y, litros: e.target.value } : y)))} placeholder="Litros de mosto" className="input w-36 py-1" />
            {v && <span className={`text-xs ${pasa ? 'text-destructive' : 'text-muted-foreground'}`}>{pasa ? 'No entra: ' : 'Libre: '}{fmt(v.libre)} L</span>}
            {filas.length > 1 && <button type="button" className="text-xs text-destructive" onClick={() => setFilas((xs) => xs.filter((_, j) => j !== i))}>Quitar</button>}
          </div>
        );
      })}
      <button type="button" className="text-xs link" onClick={() => setFilas((xs) => [...xs, { vasija_id: '', litros: '' }])}>+ Otra vasija</button>
      <div className="flex flex-wrap gap-6 pt-2 text-sm">
        <span>Total: <b className="tabular-nums">{fmt(total)} L</b></span>
        <span>
          Rendimiento: <b className={`tabular-nums ${rend > 85 ? 'text-destructive' : ''}`}>{total ? `${fmt(rend)} L cada 100 kg` : '—'}</b>
          <span className="ml-1 text-xs text-muted-foreground">(lo habitual en tintos es 65 a 75)</span>
        </span>
      </div>
    </div>
  );
}
