import { et } from '@/lib/format';
import { fechaHora, type PedidoCliente } from '@/lib/portal';
import { tonoEstado } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';


/** Seguimiento de un pedido de cliente: enviado → derivado → confirmado → entregado */
export function Seguimiento({ p, paraCliente = false }: { p: PedidoCliente; paraCliente?: boolean }) {
  const pasos = [
    { estado: 'enviado', label: paraCliente ? 'Enviado' : 'Enviado por el cliente', en: p.enviado_en },
    { estado: 'derivado', label: paraCliente ? 'Revisado por la bodega' : 'Derivado al distribuidor', en: p.derivado_en },
    { estado: 'confirmado', label: 'Confirmado por el distribuidor', en: p.confirmado_en },
    { estado: 'entregado', label: 'Entregado', en: p.entregado_en },
  ];
  const cerrado = p.estado === 'rechazado' || p.estado === 'cancelado';
  return (
    <div>
      <ol className="grid gap-3 sm:grid-cols-4">
        {pasos.map((x, i) => {
          const hecho = !!x.en;
          return (
            <li key={x.estado} className={`rounded-lg border p-3 text-sm ${hecho ? 'border-success/30 bg-success/10' : 'border-border bg-card text-muted-foreground'}`}>
              <div className="text-xs font-semibold">{i + 1}. {x.label}</div>
              <div className="mt-1 text-xs">{hecho ? fechaHora(x.en) : '—'}</div>
            </li>
          );
        })}
      </ol>
      {cerrado && (
        <div className="mt-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <Insignia tono={tonoEstado(p.estado)}>{et(p.estado)}</Insignia>{' '}
          {p.estado === 'cancelado'
            ? `Cancelado por el cliente el ${fechaHora(p.cancelado_en)}.`
            : `Rechazado por ${p.rechazado_por === 'distribuidor' ? 'el distribuidor' : 'la bodega'} el ${fechaHora(p.rechazado_en)}: ${p.motivo_rechazo}`}
        </div>
      )}
    </div>
  );
}
