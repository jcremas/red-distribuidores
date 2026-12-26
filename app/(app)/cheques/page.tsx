import Link from 'next/link';
import { Chip, ListaAdaptable, Paginador, armarUrl } from '@/components/svi/lista';
import { POR_PAGINA, numeroPagina, rangoPagina } from '@/lib/paginacion';
import { VISTAS_CHEQUES, consultaCheques, vistaCheques } from '@/lib/consultas/administracion';
import { sesionInterna } from '@/lib/auth';
import { et, fecha, hoy, pesos } from '@/lib/format';
import { resumenCheques } from '@/lib/resumenes';
import { Aviso } from '@/components/ui';
import { Enviar, ExportarCSV } from '@/components/client';
import { BOTON, Encabezado, Panel, Vacio } from '@/components/svi/pagina';
import { Kpi } from '@/components/svi/kpi';
import { Insignia } from '@/components/svi/insignias';
import { tonoEstado } from '@/components/svi/tonos';
import { EnviarSvi } from '@/components/svi/enviar';
import { Campo } from '@/components/svi/hoja';

const caja = 'h-11 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground md:h-9';
import { cambiarEstadoCheque, cargarChequeTercero, incorporarCheques } from '../acciones';

type Cheque = {
  id: string; tipo: string; echeq: boolean; numero: string; banco: string | null; librador: string | null; importe: number;
  fecha_pago: string; estado: string; fecha_estado: string | null; distribuidor: string | null; entregado_a: string | null;
  dias: number; pago_emitido_id: string | null; notas: string | null;
};

const VISTAS = VISTAS_CHEQUES;

export default async function Cheques({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; v?: string; pagina?: string }> }) {
  const sp = await searchParams;
  const vista = vistaCheques(sp.v);
  const cfg = VISTAS[vista];
  const { supabase } = await sesionInterna();
  const pagina = numeroPagina(sp.pagina);
  const q = consultaCheques(supabase, vista, { count: 'exact' }).range(...rangoPagina(pagina));
  const [{ data, count }, abiertos] = await Promise.all([
    q,
    resumenCheques(supabase, hoy()),
  ]);
  const cheques = (data ?? []) as Cheque[];
  // Totales sumados en la base (0058): importe_30 = lo que vence hasta dentro de 30 días.
  const suma = (f: (c: { tipo: string; estado: string }) => boolean, k: 'importe' | 'importe_30' = 'importe') =>
    abiertos.filter(f).reduce((s, c) => s + c[k], 0);
  const volver = vista === 'cartera' ? '/cheques' : `/cheques?v=${vista}`;

  const accion = (c: Cheque, estado: string, texto: string, peligro = false) => (
    <form action={cambiarEstadoCheque} className="inline">
      <input type="hidden" name="id" value={c.id} />
      <input type="hidden" name="estado" value={estado} />
      <input type="hidden" name="volver" value={volver} />
      <Enviar variante={peligro ? 'peligro' : 'secundario'} confirmar={peligro ? `¿Marcar el cheque ${c.numero} como rechazado?` : undefined}>{texto}</Enviar>
    </form>
  );

  const acciones = (c: Cheque) => (
    <div className="flex flex-wrap justify-end gap-2">
      {c.estado === 'en_cartera' && <>{accion(c, 'depositado', 'Depositar')}{accion(c, 'rechazado', 'Rechazado', true)}</>}
      {c.estado === 'depositado' && <>{accion(c, 'acreditado', 'Acreditado')}{accion(c, 'en_cartera', 'Volver a cartera')}{accion(c, 'rechazado', 'Rechazado', true)}</>}
      {c.estado === 'endosado' && accion(c, 'rechazado', 'Lo rechazaron', true)}
      {c.estado === 'emitido' && accion(c, 'debitado', 'Debitado')}
      {c.estado === 'debitado' && accion(c, 'emitido', 'Deshacer')}
    </div>
  );
  const cuando = (c: Cheque) => ['en_cartera', 'emitido', 'depositado'].includes(c.estado) ? (c.dias > 0 ? `en ${c.dias} días` : c.dias === 0 ? 'hoy' : `hace ${-c.dias} días`) : null;
  const atrasado = (c: Cheque) => c.dias < 0 && ['en_cartera', 'emitido'].includes(c.estado);
  const quien = (c: Cheque) => cfg.tipo === 'tercero' ? c.distribuidor ?? c.librador ?? '—' : c.entregado_a ?? '—';

  return (
    <div className="font-svi">
      <Encabezado sobre="Administración · Finanzas"
        titulo="Cheques"
        bajada="Cartera de cheques de terceros (recibidos de distribuidores) y cheques propios emitidos"
        acciones={
          <>
            <ExportarCSV nombre={`cheques-${vista}`} exportar={{ clave: 'cheques', filtros: { v: vista } }} />
            <Link href="/pagos/nuevo" className={BOTON.borde}>Pagar con cheques</Link>
          </>
        }
      />
      <Aviso sp={sp} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi etiqueta="En cartera" valor={pesos(suma((c) => c.estado === 'en_cartera'))} detalle="Disponibles para depositar o endosar" />
        <Kpi etiqueta="Depositados (a acreditar)" valor={pesos(suma((c) => c.estado === 'depositado'))} orden={1} />
        <Kpi etiqueta="Propios a debitar" valor={pesos(suma((c) => c.estado === 'emitido'))} tono={suma((c) => c.estado === 'emitido', 'importe_30') > 0 ? 'alerta' : 'neutro'} detalle={`${pesos(suma((c) => c.estado === 'emitido', 'importe_30'))} en los próximos 30 días`} orden={2} />
        <Kpi etiqueta="Terceros a cobrar en 30 días" valor={pesos(suma((c) => c.tipo === 'tercero', 'importe_30'))} orden={3} />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-1.5 print:hidden">
        {Object.entries(VISTAS).map(([k, v]) => (
          <Chip key={k} href={k === 'cartera' ? '/cheques' : `/cheques?v=${k}`} activo={vista === k}>{v.titulo}</Chip>
        ))}
        <span className="ml-auto text-xs text-muted-foreground">{count ?? 0} cheques</span>
      </div>

      <ListaAdaptable
        vacio={cheques.length ? undefined : <Vacio titulo="Sin cheques" texto="No hay cheques en esta lista." />}
        tabla={
          <table className="tabla w-full text-sm">
            <thead><tr><th>Se cobra</th><th>Número</th><th>Banco</th><th>{cfg.tipo === 'tercero' ? 'Recibido de' : 'Entregado a'}</th>{cfg.tipo === 'tercero' && <th>Entregado a</th>}<th className="num">Importe</th><th>Estado</th><th></th></tr></thead>
            <tbody>
              {cheques.map((c) => (
                <tr key={c.id}>
                  <td className={`tabular-nums ${atrasado(c) ? 'text-warning-foreground' : ''}`}>
                    {fecha(c.fecha_pago)}
                    {cuando(c) && <div className="text-xs text-muted-foreground">{cuando(c)}</div>}
                  </td>
                  <td className="text-xs">{c.numero} {c.echeq && <Insignia tono="info">eCheq</Insignia>}</td>
                  <td className="text-xs">{c.banco ?? '—'}</td>
                  <td>{cfg.tipo === 'tercero' ? c.distribuidor ?? c.librador ?? '—' : c.pago_emitido_id ? <Link href={`/pagos/${c.pago_emitido_id}`} className="link">{c.entregado_a}</Link> : '—'}</td>
                  {cfg.tipo === 'tercero' && <td>{c.pago_emitido_id ? <Link href={`/pagos/${c.pago_emitido_id}`} className="link">{c.entregado_a}</Link> : ''}</td>}
                  <td className="num">{pesos(c.importe)}</td>
                  <td><Insignia tono={tonoEstado(c.estado)}>{et(c.estado)}</Insignia>{c.fecha_estado && c.estado !== 'en_cartera' && c.estado !== 'emitido' && <div className="text-xs text-muted-foreground">{fecha(c.fecha_estado)}</div>}</td>
                  <td className="whitespace-nowrap text-right print:hidden">{acciones(c)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        }
        tarjetas={cheques.map((c) => (
          <li key={c.id} className="space-y-2 px-4 py-3 text-sm">
            <div className="flex items-start gap-3">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{quien(c)}</span>
                <span className="block text-xs text-muted-foreground">N° {c.numero}{c.banco ? ` · ${c.banco}` : ''}{c.echeq ? ' · eCheq' : ''}</span>
                <span className={`block text-xs ${atrasado(c) ? 'text-warning-foreground' : 'text-muted-foreground'}`}>Se cobra {fecha(c.fecha_pago)}{cuando(c) ? ` · ${cuando(c)}` : ''}</span>
              </span>
              <span className="text-right"><span className="block font-medium tabular-nums">{pesos(c.importe)}</span><Insignia tono={tonoEstado(c.estado)}>{et(c.estado)}</Insignia></span>
            </div>
            {cfg.tipo === 'tercero' && c.pago_emitido_id && <p className="text-xs">Entregado a <Link href={`/pagos/${c.pago_emitido_id}`} className="link">{c.entregado_a}</Link></p>}
            <div className="print:hidden">{acciones(c)}</div>
          </li>
        ))} />
      <Paginador total={count ?? 0} pagina={pagina} porPagina={POR_PAGINA} href={(n) => armarUrl('/cheques', { v: sp.v })({ pagina: n > 1 ? String(n) : undefined })} />
      <p className="mt-2 text-xs text-muted-foreground">
        Los cheques y eCheqs que pagan los distribuidores entran solos en cartera al confirmar el pago. Un cheque rechazado no cambia la cuenta corriente: registrá el ajuste en la cuenta del distribuidor (o del proveedor, si te lo devolvió).
      </p>

      <div className="mt-6 grid gap-6 lg:grid-cols-2 print:hidden">
        <Panel titulo="Cargar cheque de terceros recibido por fuera de la app">
          <form action={cargarChequeTercero} className="grid gap-3 sm:grid-cols-2">
            <Campo etiqueta="Número *"><input name="numero" required className={caja} /></Campo>
            <Campo etiqueta="Banco"><input name="banco" className={caja} /></Campo>
            <Campo etiqueta="Librador / de quién"><input name="librador" className={caja} /></Campo>
            <Campo etiqueta="Importe *"><input type="number" name="importe" step="0.01" min={0.01} required inputMode="decimal" className={caja} /></Campo>
            <Campo etiqueta="Fecha de emisión"><input type="date" name="fecha_emision" className={caja} /></Campo>
            <Campo etiqueta="Fecha de cobro *"><input type="date" name="fecha_pago" required className={caja} /></Campo>
            <label className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" name="echeq" className="h-4 w-4" /> Es eCheq</label>
            <Campo etiqueta="Notas"><input name="notas" className={caja} /></Campo>
            <div><EnviarSvi>Cargar en cartera</EnviarSvi></div>
          </form>
        </Panel>
        <Panel titulo="Cheques recibidos antes de esta versión"
          bajada="Trae a la cartera los cheques y eCheqs de pagos de distribuidores ya confirmados. Los que todavía no llegaron a su fecha de cobro entran en cartera; los anteriores se marcan como acreditados.">
          <form action={incorporarCheques}><EnviarSvi variante="borde">Incorporar cheques recibidos</EnviarSvi></form>
        </Panel>
      </div>
    </div>
  );
}
