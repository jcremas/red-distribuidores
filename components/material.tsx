import { et } from '@/lib/format';
import { tamanoLegible, type RecursoConEnlace } from '@/lib/material';
import { Badge, Card, Vacio } from '@/components/ui';

/** Material descargable agrupado por producto (o "General"), para el portal y para la bodega. */
export function ListaMaterial({
  recursos,
  productos,
  acciones,
}: {
  recursos: RecursoConEnlace[];
  productos: Record<string, string>;
  acciones?: (r: RecursoConEnlace) => React.ReactNode;
}) {
  if (!recursos.length) return <Card><Vacio>Todavía no hay material cargado.</Vacio></Card>;
  const grupos = new Map<string, RecursoConEnlace[]>();
  for (const r of recursos) {
    const g = r.producto_id ? productos[r.producto_id] ?? 'Otros productos' : 'General';
    grupos.set(g, [...(grupos.get(g) ?? []), r]);
  }
  const orden = [...grupos.keys()].sort((a, b) => (a === 'General' ? -1 : b === 'General' ? 1 : a.localeCompare(b)));
  return (
    <div className="space-y-6">
      {orden.map((g) => (
        <Card key={g} titulo={g}>
          <ul className="divide-y divide-border">
            {grupos.get(g)!.map((r) => (
              <li key={r.id} className={`flex flex-wrap items-center gap-3 py-3 ${r.activo ? '' : 'opacity-50'}`}>
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{r.titulo}</div>
                  <div className="text-xs text-muted-foreground">
                    {et(r.tipo)}
                    {r.nombre_archivo && ` · ${r.nombre_archivo}`}
                    {r.tamano != null && ` · ${tamanoLegible(r.tamano)}`}
                    {r.descripcion && ` · ${r.descripcion}`}
                  </div>
                </div>
                {r.visible_para === 'distribuidores' && <Badge tono="vino">Solo distribuidores</Badge>}
                {!r.activo && <Badge tono="gris">Oculto</Badge>}
                {r.enlace ? (
                  <a href={r.enlace} target="_blank" rel="noopener noreferrer" className="btn-sec">{r.archivo ? 'Descargar' : 'Abrir link'}</a>
                ) : (
                  <span className="text-xs text-muted-foreground">No disponible</span>
                )}
                {acciones?.(r)}
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}
