import Link from 'next/link';
import { sesionInterna } from '@/lib/auth';
import { et, fecha, hoy, pesos } from '@/lib/format';
import { Aviso, Badge, BotonLink, Campo, Card, PageHeader, Stat, Tabla, Vacio } from '@/components/ui';
import { Enviar, ExportarCSV } from '@/components/client';
import { cambiarEstadoCheque, cargarChequeTercero, incorporarCheques } from '../acciones';

type Cheque = {
  id: string; tipo: string; echeq: boolean; numero: string; banco: string | null; librador: string | null; importe: number;
  fecha_pago: string; estado: string; fecha_estado: string | null; distribuidor: string | null; entregado_a: string | null;
  dias: number; pago_emitido_id: string | null; notas: string | null;
};

const VISTAS: Record<string, { titulo: string; tipo: string; estados?: string[] }> = {
  cartera: { titulo: 'De terceros en cartera', tipo: 'tercero', estados: ['en_cartera', 'depositado'] },
  emitidos: { titulo: 'Propios a debitar', tipo: 'propio', estados: ['emitido'] },
  terceros: { titulo: 'Historial de terceros', tipo: 'tercero' },
  propios: { titulo: 'Historial de propios', tipo: 'propio' },
};

export default async function Cheques({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; v?: string }> }) {
  const sp = await searchParams;
  const vista = sp.v && VISTAS[sp.v] ? sp.v : 'cartera';
  const cfg = VISTAS[vista];
  const { supabase } = await sesionInterna();
  let q = supabase.from('v_cheques').select('*').eq('tipo', cfg.tipo).order('fecha_pago', { ascending: !!cfg.estados }).limit(500);
  if (cfg.estados) q = q.in('estado', cfg.estados);
  const [{ data }, { data: abiertos }] = await Promise.all([
    q,
    supabase.from('cheques').select('tipo,estado,importe,fecha_pago').in('estado', ['en_cartera', 'depositado', 'emitido']).limit(2000),
  ]);
  const cheques = (data ?? []) as Cheque[];
  const suma = (f: (c: { tipo: string; estado: string; fecha_pago: string }) => boolean) =>
    (abiertos ?? []).filter(f).reduce((s, c) => s + Number(c.importe), 0);
  const h = hoy();
  const en30 = new Date(new Date(h + 'T12:00:00').getTime() + 30 * 86400000).toISOString().slice(0, 10);
  const volver = vista === 'cartera' ? '/cheques' : `/cheques?v=${vista}`;

  const accion = (c: Cheque, estado: string, texto: string, peligro = false) => (
    <form action={cambiarEstadoCheque} className="inline">
      <input type="hidden" name="id" value={c.id} />
      <input type="hidden" name="estado" value={estado} />
      <input type="hidden" name="volver" value={volver} />
      <Enviar variante={peligro ? 'peligro' : 'secundario'} confirmar={peligro ? `¿Marcar el cheque ${c.numero} como rechazado?` : undefined}>{texto}</Enviar>
    </form>
  );

  return (
    <>
      <PageHeader
        titulo="Cheques"
        sub="Cartera de cheques de terceros (recibidos de distribuidores) y cheques propios emitidos"
        acciones={
          <>
            <ExportarCSV nombre={`cheques-${vista}`} filas={cheques.map((c) => ({ Cobro: c.fecha_pago, Numero: c.numero, eCheq: c.echeq ? 'Sí' : '', Banco: c.banco ?? '', Origen: c.distribuidor ?? c.librador ?? '', 'Entregado a': c.entregado_a ?? '', Importe: c.importe, Estado: et(c.estado) }))} />
            <BotonLink href="/pagos/nuevo" variante="secundario">Pagar con cheques</BotonLink>
          </>
        }
      />
      <Aviso sp={sp} />
      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        <Stat label="En cartera" valor={pesos(suma((c) => c.estado === 'en_cartera'))} detalle="Disponibles para depositar o endosar" />
        <Stat label="Depositados (a acreditar)" valor={pesos(suma((c) => c.estado === 'depositado'))} />
        <Stat label="Propios a debitar" valor={pesos(suma((c) => c.estado === 'emitido'))} tono={suma((c) => c.estado === 'emitido' && c.fecha_pago <= en30) > 0 ? 'alerta' : 'neutro'} detalle={`${pesos(suma((c) => c.estado === 'emitido' && c.fecha_pago <= en30))} en los próximos 30 días`} />
        <Stat label="Terceros a cobrar en 30 días" valor={pesos(suma((c) => c.tipo === 'tercero' && c.fecha_pago <= en30))} />
      </div>

      <div className="mb-4 flex flex-wrap gap-1 print:hidden">
        {Object.entries(VISTAS).map(([k, v]) => (
          <Link key={k} href={k === 'cartera' ? '/cheques' : `/cheques?v=${k}`} className={`rounded-md px-3 py-1.5 text-sm ${vista === k ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}>{v.titulo}</Link>
        ))}
      </div>

      <Card titulo={`${cfg.titulo} (${cheques.length})`}>
        <Tabla>
          <thead><tr><th>Se cobra</th><th>Número</th><th>Banco</th><th>{cfg.tipo === 'tercero' ? 'Recibido de' : 'Entregado a'}</th>{cfg.tipo === 'tercero' && <th>Entregado a</th>}<th className="num">Importe</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            {cheques.map((c) => (
              <tr key={c.id}>
                <td className={c.dias < 0 && ['en_cartera', 'emitido'].includes(c.estado) ? 'text-warning-foreground' : ''}>
                  {fecha(c.fecha_pago)}
                  {['en_cartera', 'emitido', 'depositado'].includes(c.estado) && <div className="text-xs text-muted-foreground">{c.dias > 0 ? `en ${c.dias} días` : c.dias === 0 ? 'hoy' : `hace ${-c.dias} días`}</div>}
                </td>
                <td className="text-xs">{c.numero} {c.echeq && <Badge tono="azul">eCheq</Badge>}</td>
                <td className="text-xs">{c.banco ?? '—'}</td>
                <td>{cfg.tipo === 'tercero' ? c.distribuidor ?? c.librador ?? '—' : c.pago_emitido_id ? <Link href={`/pagos/${c.pago_emitido_id}`} className="link">{c.entregado_a}</Link> : '—'}</td>
                {cfg.tipo === 'tercero' && <td>{c.pago_emitido_id ? <Link href={`/pagos/${c.pago_emitido_id}`} className="link">{c.entregado_a}</Link> : ''}</td>}
                <td className="num">{pesos(c.importe)}</td>
                <td><Badge estado={c.estado}>{et(c.estado)}</Badge>{c.fecha_estado && c.estado !== 'en_cartera' && c.estado !== 'emitido' && <div className="text-xs text-muted-foreground">{fecha(c.fecha_estado)}</div>}</td>
                <td className="whitespace-nowrap text-right print:hidden">
                  <div className="flex justify-end gap-2">
                    {c.estado === 'en_cartera' && <>{accion(c, 'depositado', 'Depositar')}{accion(c, 'rechazado', 'Rechazado', true)}</>}
                    {c.estado === 'depositado' && <>{accion(c, 'acreditado', 'Acreditado')}{accion(c, 'en_cartera', 'Volver a cartera')}{accion(c, 'rechazado', 'Rechazado', true)}</>}
                    {c.estado === 'endosado' && accion(c, 'rechazado', 'Lo rechazaron', true)}
                    {c.estado === 'emitido' && accion(c, 'debitado', 'Debitado')}
                    {c.estado === 'debitado' && accion(c, 'emitido', 'Deshacer')}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </Tabla>
        {!cheques.length && <Vacio>No hay cheques en esta lista.</Vacio>}
        <p className="mt-2 text-xs text-muted-foreground">
          Los cheques y eCheqs que pagan los distribuidores entran solos en cartera al confirmar el pago. Un cheque rechazado no cambia la cuenta corriente: registrá el ajuste en la cuenta del distribuidor (o del proveedor, si te lo devolvió).
        </p>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2 print:hidden">
        <Card titulo="Cargar cheque de terceros recibido por fuera de la app">
          <form action={cargarChequeTercero} className="grid gap-3 sm:grid-cols-2">
            <Campo label="Número *"><input name="numero" required className="input w-full" /></Campo>
            <Campo label="Banco"><input name="banco" className="input w-full" /></Campo>
            <Campo label="Librador / de quién"><input name="librador" className="input w-full" /></Campo>
            <Campo label="Importe *"><input type="number" name="importe" step="0.01" min={0.01} required className="input w-full" /></Campo>
            <Campo label="Fecha de emisión"><input type="date" name="fecha_emision" className="input w-full" /></Campo>
            <Campo label="Fecha de cobro *"><input type="date" name="fecha_pago" required className="input w-full" /></Campo>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="echeq" /> Es eCheq</label>
            <Campo label="Notas"><input name="notas" className="input w-full" /></Campo>
            <div><Enviar>Cargar en cartera</Enviar></div>
          </form>
        </Card>
        <Card titulo="Cheques recibidos antes de esta versión">
          <p className="mb-3 text-sm text-muted-foreground">
            Trae a la cartera los cheques y eCheqs de pagos de distribuidores ya confirmados. Los que todavía no llegaron a su fecha de cobro entran en cartera; los anteriores se marcan como acreditados.
          </p>
          <form action={incorporarCheques}><Enviar variante="secundario">Incorporar cheques recibidos</Enviar></form>
        </Card>
      </div>
    </>
  );
}
