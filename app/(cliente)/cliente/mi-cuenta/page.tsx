import Link from 'next/link';
import { sesionCliente } from '@/lib/auth';
import { et, fecha, hoy, MEDIOS, pesos } from '@/lib/format';
import { Aviso } from '@/components/ui';
import { Enviar } from '@/components/client';
import { Encabezado } from '@/components/svi/pagina';
import { informarPagoCliente } from '@/app/(app)/acciones';
import { tonoEstado } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';
import { Campo } from '@/components/svi/hoja';

type Cuenta = {
  razon_social: string; dias_pago: number; saldo: number; vencido: number; por_confirmar: number;
  facturas: { id: string; tipo: string; comprobante: string | null; fecha: string; vencimiento: string; importe: number; pendiente: number; estado: string; descripcion: string | null }[];
  creditos: { fecha: string; tipo: string; comprobante: string | null; importe: number; descripcion: string | null }[];
  pagos: { fecha: string; importe: number; medio: string; numero: string | null; estado: string }[];
};

// Mi cuenta con Descomunal: lo que el cliente le compró directo a la bodega (0054). La lee mi_cuenta_directa().
export default async function MiCuenta({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await sesionCliente();
  const { data } = await supabase.rpc('mi_cuenta_directa');
  const c = data as Cuenta | null;

  if (!c) {
    return (
      <div className="font-svi space-y-6">
        <Encabezado sobre="Mi cuenta" titulo="Mi cuenta con Descomunal" />
        <section className="card-soft p-5 text-sm text-muted-foreground">
          Todavía no le compraste directo a la bodega. Tus compras a tu distribuidor se pagan a él; las ves en <Link className="link" href="/cliente/compras">Mis compras</Link>.
        </section>
      </div>
    );
  }
  const abiertas = c.facturas.filter((f) => Number(f.pendiente) > 0);

  return (
    <div className="font-svi space-y-6">
      <Encabezado sobre="Mi cuenta" titulo="Mi cuenta con Descomunal" bajada={`${c.razon_social} · ${c.dias_pago ? `pago a ${c.dias_pago} días` : 'pago contado'}`} />
      <Aviso sp={sp} />

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="card-soft p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Saldo</p>
          <p className="font-display text-3xl font-semibold tabular-nums text-foreground">{pesos(Number(c.saldo))}</p>
        </div>
        <div className="card-soft p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Vencido</p>
          <p className={`font-display text-3xl font-semibold tabular-nums ${Number(c.vencido) > 0 ? 'text-destructive' : 'text-foreground'}`}>{pesos(Number(c.vencido))}</p>
        </div>
        <div className="card-soft p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Pagos por confirmar</p>
          <p className="font-display text-3xl font-semibold tabular-nums text-foreground">{pesos(Number(c.por_confirmar))}</p>
        </div>
      </section>

      <section className="card-soft">
        <header className="border-b border-border px-5 py-4"><h2 className="text-[15px] font-semibold text-foreground">Facturas</h2></header>
        {c.facturas.length ? (
          <ul className="divide-y divide-border px-5">
            {c.facturas.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="font-medium text-foreground">{f.comprobante ?? et(f.tipo)}</span>
                  <span className="block text-xs text-muted-foreground">{fecha(f.fecha)} · vence {fecha(f.vencimiento)}{f.descripcion ? ` · ${f.descripcion}` : ''}</span>
                </span>
                <Insignia tono={tonoEstado(f.estado)}>{et(f.estado)}</Insignia>
                <span className="w-32 text-right tabular-nums">
                  <span className="font-medium text-foreground">{pesos(Number(f.importe))}</span>
                  {Number(f.pendiente) > 0 && Number(f.pendiente) < Number(f.importe) && <span className="block text-xs text-muted-foreground">debe {pesos(Number(f.pendiente))}</span>}
                </span>
              </li>
            ))}
          </ul>
        ) : <p className="px-5 py-4 text-sm text-muted-foreground">Todavía no hay facturas.</p>}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card-soft p-5">
          <h2 className="mb-3 text-[15px] font-semibold text-foreground">Informar un pago</h2>
          <form action={informarPagoCliente} className="grid gap-3 sm:grid-cols-2">
            <Campo etiqueta="Importe *"><input name="importe" type="number" min={0.01} step="0.01" required defaultValue={abiertas.length ? Number(c.saldo) || undefined : undefined} className="input w-full" /></Campo>
            <Campo etiqueta="Fecha"><input name="fecha" type="date" defaultValue={hoy()} max={hoy()} className="input w-full" /></Campo>
            <Campo etiqueta="Medio">
              <select name="medio" className="input w-full" defaultValue="transferencia">
                {MEDIOS.map((m) => <option key={m} value={m}>{et(m)}</option>)}
              </select>
            </Campo>
            <Campo etiqueta="N° de operación o cheque"><input name="numero" className="input w-full" /></Campo>
            <Campo etiqueta="Banco"><input name="banco" className="input w-full" /></Campo>
            <Campo etiqueta="Vencimiento del cheque" ayuda="Solo cheque o eCheq."><input name="fecha_acreditacion" type="date" className="input w-full" /></Campo>
            <div className="sm:col-span-2"><Campo etiqueta="Comentario"><input name="notas" className="input w-full" /></Campo></div>
            <div className="sm:col-span-2"><Enviar>Informar pago</Enviar></div>
          </form>
          <p className="mt-2 text-xs text-muted-foreground">Impacta en tu saldo cuando la bodega lo confirma.</p>
        </section>

        <section className="card-soft p-5">
          <h2 className="mb-3 text-[15px] font-semibold text-foreground">Pagos y créditos</h2>
          {c.pagos.length || c.creditos.length ? (
            <ul className="space-y-2 text-sm">
              {c.pagos.map((p, i) => (
                <li key={`p${i}`} className="flex justify-between gap-2">
                  <span>{fecha(p.fecha)} · {et(p.medio)}{p.numero ? ` ${p.numero}` : ''} <Insignia tono={tonoEstado(p.estado)}>{et(p.estado)}</Insignia></span>
                  <span className="tabular-nums">{pesos(Number(p.importe))}</span>
                </li>
              ))}
              {c.creditos.filter((x) => x.tipo !== 'pago').map((x, i) => (
                <li key={`c${i}`} className="flex justify-between gap-2">
                  <span>{fecha(x.fecha)} · {x.comprobante ?? et(x.tipo)}{x.descripcion ? ` · ${x.descripcion}` : ''}</span>
                  <span className="tabular-nums">{pesos(Number(x.importe))}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">Sin pagos todavía.</p>}
        </section>
      </div>
    </div>
  );
}
