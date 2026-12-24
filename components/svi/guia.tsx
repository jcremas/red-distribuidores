import Link from 'next/link';
import { Plus } from 'lucide-react';
import { Encabezado, Panel, Vacio, BOTON } from './pagina';
import { Kpi } from './kpi';
import { Insignia, PuntoVino, InsigniaPrioridad } from './insignias';
import { CAMPO, Campo, ChipsEstado, Dato, Hoja, LineaDeTiempo, NumeroGrande, PieRegistrar } from './hoja';
import { BarraLista, Chip, FilaTarjeta, ListaAdaptable, armarUrl } from './lista';
import { iconoDe } from './iconos';

// Guía de estilos 3.0 (uso interno del equipo): cada componente del sistema visual con sus variantes.
// Los valores son de muestra y lo aclara cada bloque: no se leen datos del sistema.
export function GuiaEstilos({ ruta, sp }: { ruta: string; sp: { hoja?: string; q?: string; estado?: string } }) {
  const url = armarUrl(ruta, sp);
  const tokens = ['background', 'foreground', 'card', 'muted', 'border', 'primary', 'success', 'warning', 'destructive', 'info'];
  return (
    <div className="font-svi">
      <Encabezado sobre="Equipo" titulo="Guía de estilos" bajada="Componentes del estilo 3.0 con valores de muestra. Usalos antes de crear uno nuevo; si hace falta uno, agregalo acá primero."
        acciones={<><Link href={url({ hoja: 'registrar' })} scroll={false} className={BOTON.primario}><Plus className="h-4 w-4" /> Registrar (panel)</Link><Link href={url({ hoja: 'ficha' })} scroll={false} className={BOTON.borde}>Abrir ficha</Link></>} />

      <Panel titulo="Colores (tokens)" bajada="Verde, ámbar y rojo solo para estados. Bordó para selección y acción principal; dorado con moderación." className="mb-6">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {tokens.map((t) => (
            <div key={t} className="overflow-hidden rounded-lg border border-border">
              <div className="h-12" style={{ background: `oklch(var(--${t}))` }} />
              <div className="px-2 py-1 text-xs text-muted-foreground">{t}</div>
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-4 text-sm">
          <span className="inline-flex items-center gap-1.5"><PuntoVino color="tinto" /> Tinto</span>
          <span className="inline-flex items-center gap-1.5"><PuntoVino color="blanco" /> Blanco</span>
          <span className="inline-flex items-center gap-1.5"><PuntoVino color="rosado" /> Rosado</span>
        </div>
      </Panel>

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Panel titulo="Tipografía y botones">
          <p className="font-display text-4xl font-semibold leading-tight">Cormorant para títulos</p>
          <p className="mt-1 text-[15px]">DM Sans para texto, controles y tablas. Cifras <span className="tabular-nums">412.300 L · $ 1.234,56 · 12/03/2025</span>.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className={BOTON.primario}>Primario</button>
            <button type="button" className={BOTON.borde}>Alternativa</button>
            <button type="button" className={BOTON.fantasma}>Terciaria</button>
            <button type="button" disabled className={BOTON.primario}>Deshabilitado</button>
          </div>
        </Panel>
        <Panel titulo="Insignias de estado" bajada="Una insignia no es un botón.">
          <div className="flex flex-wrap gap-2">
            <Insignia tono="ok">Entregado</Insignia><Insignia tono="alerta">Por aprobar</Insignia><Insignia tono="peligro" punto>Riesgo</Insignia>
            <Insignia tono="info">Enviado</Insignia><Insignia tono="vino">Emitida</Insignia><Insignia tono="oro">Destacado</Insignia><Insignia>Borrador</Insignia>
            <InsigniaPrioridad prioridad="Alta" /><InsigniaPrioridad prioridad="Media" /><InsigniaPrioridad prioridad="Baja" />
          </div>
        </Panel>
      </div>

      <h2 className="mb-3 font-display text-2xl font-semibold">Indicadores (muestra)</h2>
      <div className="mb-6 grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 xl:grid-cols-4">
        <Kpi etiqueta="Litros en bodega" valor="412.300" unidad="L" detalle="valor de muestra" />
        <Kpi etiqueta="Deuda vencida" valor="$ 1.234.567" tono="peligro" detalle="valor de muestra" />
        <Kpi etiqueta="Pedidos por confirmar" valor="7" tono="alerta" />
        <Kpi etiqueta="Ocupación" valor="78" unidad="%" />
      </div>

      <h2 className="mb-3 font-display text-2xl font-semibold">Lista: búsqueda, chips, total y Limpiar</h2>
      <BarraLista ruta={ruta} params={sp} q={sp.q} placeholder="Buscá por código o nombre"
        chips={<>
          <Chip href={url({ estado: sp.estado === 'abiertos' ? undefined : 'abiertos' })} activo={sp.estado === 'abiertos'}>{sp.estado === 'abiertos' ? 'Estado: abiertos' : 'Abiertos'}</Chip>
          <Chip href={url({ estado: sp.estado === 'cerrados' ? undefined : 'cerrados' })} activo={sp.estado === 'cerrados'}>{sp.estado === 'cerrados' ? 'Estado: cerrados' : 'Cerrados'}</Chip>
        </>}
        total="3 filas de muestra · $ 123.456" />
      <ChipsEstado opciones={[{ id: 'todos', texto: 'Todos', n: 12 }, { id: 'solicitado', texto: 'Solicitado', n: 4 }, { id: 'confirmado', texto: 'Confirmado', n: 8 }]} activo="todos" href={() => ruta} />
      <div className="mb-6">
        <ListaAdaptable
          tabla={<table className="tabla w-full text-sm"><thead><tr><th>Código</th><th>Detalle</th><th>Estado</th><th className="num">Importe</th></tr></thead>
            <tbody>{['P-0012', 'P-0013', 'P-0014'].map((c, i) => <tr key={c}><td className="font-medium">{c}</td><td>Distribuidor de muestra {i + 1}</td><td><Insignia tono={i ? 'info' : 'alerta'}>{i ? 'Confirmado' : 'Solicitado'}</Insignia></td><td className="num">$ {(123456 * (i + 1)).toLocaleString('es-AR')}</td></tr>)}</tbody></table>}
          tarjetas={['P-0012', 'P-0013', 'P-0014'].map((c, i) => <li key={c}><FilaTarjeta href={url({ hoja: 'ficha' })} titulo={c} detalle={`Distribuidor de muestra ${i + 1}`} estado={<Insignia tono={i ? 'info' : 'alerta'}>{i ? 'Confirmado' : 'Solicitado'}</Insignia>} cifra={`$ ${(123456 * (i + 1)).toLocaleString('es-AR')}`} /></li>)} />
      </div>
      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Panel titulo="Vacío"><Vacio titulo="Ningún pedido coincide" texto="Sacá un filtro o limpiá la búsqueda." /></Panel>
        <Panel titulo="Cargando"><div className="space-y-2" aria-busy="true">{[0, 1, 2].map((k) => <div key={k} className="h-14 animate-pulse rounded-lg bg-muted" />)}</div></Panel>
      </div>
      <Panel titulo="Iconos del menú" bajada="Uno por destino: la barra compacta y la barra inferior los usan." className="mb-6">
        <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
          {[['/', 'Panel'], ['/pedidos', 'Pedidos'], ['/cuenta-corriente', 'Cuenta corriente'], ['/distribuidores', 'Distribuidores'], ['/bodega/lotes', 'Lotes de vino'], ['/bodega/vasijas', 'Vasijas'], ['/bodega/ordenes', 'Órdenes de trabajo'], ['/compras/solicitudes', 'Solicitudes de compra'], ['/cashflow', 'Cashflow'], ['/cheques', 'Cheques']].map(([h, l]) => { const I = iconoDe(h); return <span key={h} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2 py-1"><I className="h-4 w-4" />{l}</span>; })}
        </div>
      </Panel>

      {sp.hoja === 'ficha' && (
        <Hoja cerrar={url({ hoja: undefined })} sobre="Ficha de muestra" titulo="TK-01" insignias={<Insignia tono="ok">Operativa</Insignia>} bajada="Escape cierra; el foco vuelve a quien la abrió.">
          <div className="grid grid-cols-2 gap-2"><NumeroGrande etiqueta="Contenido" valor="8.400" unidad="L" /><NumeroGrande etiqueta="Lugar libre" valor="1.600" unidad="L" /></div>
          <dl className="grid grid-cols-2 gap-4 rounded-xl border border-border bg-card p-4"><Dato etiqueta="Tipo">Tanque</Dato><Dato etiqueta="Capacidad">10.000 L</Dato></dl>
          <LineaDeTiempo hitos={[{ id: '1', titulo: 'Trasiego de muestra', pie: '12/03/2025' }, { id: '2', titulo: 'Análisis de muestra', pie: '10/03/2025' }]} />
        </Hoja>
      )}
      {sp.hoja === 'registrar' && (
        <Hoja cerrar={url({ hoja: undefined })} sobre="Registrar" titulo="Formulario de muestra" bajada="No guarda nada: muestra el patrón del panel." pie={<PieRegistrar cerrar={url({ hoja: undefined })} form="form-muestra" />}>
          <form id="form-muestra" action={ruta} className="space-y-4">
            <Campo etiqueta="Distribuidor"><select className={CAMPO}><option>Elegí una opción</option></select></Campo>
            <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
              <Campo etiqueta="Cantidad" unidad="cajas"><input inputMode="decimal" className={`${CAMPO} pr-16`} /></Campo>
              <Campo etiqueta="Fecha"><input type="date" className={CAMPO} /></Campo>
            </div>
            <Campo etiqueta="Nota"><textarea rows={3} className={`${CAMPO} h-auto py-2`} /></Campo>
          </form>
        </Hoja>
      )}
    </div>
  );
}
