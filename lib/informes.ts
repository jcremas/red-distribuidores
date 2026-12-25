// Catálogo de informes por espacio (migracion-svi, informes-por-espacio.md).
// Cada informe disponible abre la pantalla REAL que ya lo muestra y lo descarga: el catálogo
// no genera archivos ni calcula nada nuevo. Lo que todavía no existe va como «propuesto», sin acción.
// Permisos: la tarjeta se oculta según el rol, pero la pantalla de destino vuelve a controlar
// el acceso (sesionInterna / sesionBodega / RLS); esconder la tarjeta no es la seguridad.

export type EspacioInforme = 'red' | 'bodega' | 'admin';
export type Descarga = 'csv' | 'imprimir' | 'pantalla';
export type Informe = {
  id: string;
  espacio: EspacioInforme;
  grupo: string;
  titulo: string;
  texto: string;
  ruta?: string; // sin ruta = propuesto, todavía no existe
  descarga: Descarga[];
  plata?: boolean; // muestra importes: nunca al enólogo ni al operario
};

export const INFORMES: Informe[] = [
  // Bodega
  { id: 'vasijas', espacio: 'bodega', grupo: 'Existencias', titulo: 'Existencias por vasija', texto: 'Cada vasija con capacidad, litros, ocupación, lote y estado. Se filtra por situación y tipo.', ruta: '/bodega/vasijas', descarga: ['csv'] },
  { id: 'lotes', espacio: 'bodega', grupo: 'Existencias', titulo: 'Lotes de vino', texto: 'Lotes con litros, estado, color y composición.', ruta: '/bodega/lotes', descarga: ['csv'] },
  { id: 'movimientos', espacio: 'bodega', grupo: 'Movimientos', titulo: 'Libro de movimientos', texto: 'Trasiegos, cortes, mermas, ingresos y salidas con fecha, vasijas y litros. Se filtra por período, tipo y estado.', ruta: '/bodega/movimientos', descarga: ['csv'] },
  { id: 'flujo', espacio: 'bodega', grupo: 'Movimientos', titulo: 'Flujo del vino', texto: 'Balance del período: existencia inicial, entradas, salidas, mermas y existencia final.', ruta: '/bodega/tablero', descarga: ['pantalla'] },
  { id: 'rio', espacio: 'bodega', grupo: 'Movimientos', titulo: 'Río del vino', texto: 'Recorrido de los litros entre lotes por semana, mes o trimestre.', ruta: '/bodega/rio', descarga: ['pantalla'] },
  { id: 'pesadas', espacio: 'bodega', grupo: 'Vendimia', titulo: 'Parte de vendimia', texto: 'Pesadas de la campaña con productor, varietal, kilos y muestra (°Brix, acidez, pH).', ruta: '/bodega/vendimia/recepciones', descarga: ['csv'] },
  { id: 'inv', espacio: 'bodega', grupo: 'Normativa', titulo: 'Resumen para el INV', texto: 'Existencias y conceptos por establecimiento, color y tenedor; despachos, fraccionamiento y cosecha. Es un resumen de trabajo, no la declaración oficial.', ruta: '/bodega/inv', descarga: ['csv'] },
  { id: 'analisis', espacio: 'bodega', grupo: 'Calidad', titulo: 'Análisis de laboratorio', texto: 'Últimos valores por lote con las alertas según el color del vino.', ruta: '/bodega/analisis', descarga: ['pantalla'] },
  { id: 'ordenes', espacio: 'bodega', grupo: 'Operación', titulo: 'Órdenes de trabajo', texto: 'Tareas por estado, responsable y vencimiento.', ruta: '/bodega/ordenes', descarga: ['pantalla'] },
  { id: 'barricas', espacio: 'bodega', grupo: 'Operación', titulo: 'Barricas y rellenos', texto: 'Grupos de barricas con último relleno y evaporación de 12 meses.', ruta: '/bodega/barricas', descarga: ['pantalla'] },
  { id: 'embotellados', espacio: 'bodega', grupo: 'Operación', titulo: 'Embotellado', texto: 'Lotes de botella con fecha, litros envasados, botellas y merma.', ruta: '/bodega/embotellados', descarga: ['pantalla'] },
  { id: 'inventario', espacio: 'bodega', grupo: 'Operación', titulo: 'Inventario físico y diferencias', texto: 'Conteos por vasija contra el saldo registrado.', ruta: '/bodega/inventario', descarga: ['pantalla'] },
  { id: 'costos-bodega', espacio: 'bodega', grupo: 'Costos', titulo: 'Costo por lote', texto: 'Origen, insumos, elaboración, guarda y financiero hasta el litro de cada lote.', ruta: '/bodega/costos', descarga: ['csv'], plata: true },
  { id: 'liquidaciones', espacio: 'bodega', grupo: 'Costos', titulo: 'Liquidaciones de uva', texto: 'Uva a liquidar y liquidaciones hechas por productor.', ruta: '/bodega/liquidaciones', descarga: ['csv'], plata: true },
  { id: 'calidad-csv', espacio: 'bodega', grupo: 'Calidad', titulo: 'Análisis y catas en un archivo', texto: 'Hoy se consultan en pantalla; la descarga está por hacer.', descarga: [] },

  // Red
  { id: 'tablero', espacio: 'red', grupo: 'Ventas', titulo: 'Ventas mensuales', texto: 'Facturación por mes contra el año anterior y antigüedad de la deuda.', ruta: '/tablero', descarga: ['csv'], plata: true },
  { id: 'estadisticas', espacio: 'red', grupo: 'Ventas', titulo: 'Ventas por distribuidor y rotación', texto: 'Rentabilidad de productos, ROI por distribuidor, ranking de clientes, rotación y precios de mercado.', ruta: '/estadisticas', descarga: ['csv'], plata: true },
  { id: 'ventas', espacio: 'red', grupo: 'Ventas', titulo: 'Ventas de los distribuidores', texto: 'Ventas registradas por los distribuidores a sus clientes (sell-out).', ruta: '/ventas', descarga: ['csv'] },
  { id: 'pedidos', espacio: 'red', grupo: 'Pedidos', titulo: 'Pedidos y cumplimiento', texto: 'Todos los pedidos con su recorrido: enviados, confirmados, entregados y pendientes.', ruta: '/pedidos-todos', descarga: ['pantalla'] },
  { id: 'a-facturar', espacio: 'red', grupo: 'Pedidos', titulo: 'A facturar', texto: 'Pedidos en firme y consignación vendida pendientes de factura. Ver no factura nada.', ruta: '/cuenta-corriente/a-facturar', descarga: ['pantalla'], plata: true },
  { id: 'stock', espacio: 'red', grupo: 'Stock', titulo: 'Stock en la red', texto: 'Existencias por distribuidor y producto, en firme y en consignación.', ruta: '/stock', descarga: ['csv'] },
  { id: 'saldos', espacio: 'red', grupo: 'Cobranzas', titulo: 'Cuenta corriente y saldos', texto: 'Saldo, vencido, límite y último pago de cada distribuidor; el detalle de cada uno se imprime.', ruta: '/cuenta-corriente', descarga: ['csv', 'imprimir'], plata: true },
  { id: 'clientes', espacio: 'red', grupo: 'Clientes', titulo: 'Clientes de la red', texto: 'Clientes de cada distribuidor con su lista y contacto.', ruta: '/clientes', descarga: ['csv'] },
  { id: 'crm', espacio: 'red', grupo: 'Clientes', titulo: 'Oportunidades y cuentas', texto: 'Oportunidades del CRM por etapa y responsable.', ruta: '/crm', descarga: ['csv'] },
  { id: 'competencia', espacio: 'red', grupo: 'Clientes', titulo: 'Precios de la competencia', texto: 'Relevamientos de precios en el mercado.', ruta: '/competencia', descarga: ['csv'] },
  { id: 'conteos', espacio: 'red', grupo: 'Stock', titulo: 'Conteos y devoluciones en un archivo', texto: 'Hoy se consultan en pantalla; la descarga está por hacer.', descarga: [] },

  // Administración
  { id: 'cashflow', espacio: 'admin', grupo: 'Finanzas', titulo: 'Cashflow', texto: 'Disponible, cobros y pagos proyectados por semana o mes.', ruta: '/cashflow', descarga: ['csv'], plata: true },
  { id: 'pagos', espacio: 'admin', grupo: 'Finanzas', titulo: 'Pagos y pendientes', texto: 'Pagos emitidos, obligaciones y vencimientos.', ruta: '/pagos', descarga: ['csv'], plata: true },
  { id: 'cheques', espacio: 'admin', grupo: 'Finanzas', titulo: 'Cheques', texto: 'Cheques de terceros y propios por estado y fecha de cobro.', ruta: '/cheques', descarga: ['csv'], plata: true },
  { id: 'comisiones', espacio: 'admin', grupo: 'Finanzas', titulo: 'Comisiones', texto: 'Comisión devengada y liquidada por vendedor (cada vendedor ve la suya).', ruta: '/comisiones', descarga: ['csv'], plata: true },
  { id: 'proveedores', espacio: 'admin', grupo: 'Compras', titulo: 'Proveedores y saldos', texto: 'Proveedores con su saldo; la cuenta de cada uno se imprime y exporta.', ruta: '/proveedores', descarga: ['csv', 'imprimir'], plata: true },
  { id: 'compras', espacio: 'admin', grupo: 'Compras', titulo: 'Órdenes de compra', texto: 'Órdenes con estado, % recibido y facturado.', ruta: '/compras/ordenes', descarga: ['pantalla'], plata: true },
  { id: 'necesidades', espacio: 'admin', grupo: 'Compras', titulo: 'Necesidades de compra', texto: 'Insumos a pedir según stock mínimo, recetas y embotellados planificados.', ruta: '/compras/necesidades', descarga: ['pantalla'] },
  { id: 'insumos', espacio: 'admin', grupo: 'Abastecimiento', titulo: 'Existencias de insumos', texto: 'Stock de insumos por depósito y categoría.', ruta: '/insumos', descarga: ['csv'] },
  { id: 'depositos', espacio: 'admin', grupo: 'Abastecimiento', titulo: 'Stock de depósitos', texto: 'Producto terminado e insumos en cada depósito.', ruta: '/depositos', descarga: ['csv'] },
  { id: 'produccion', espacio: 'admin', grupo: 'Abastecimiento', titulo: 'Producción y consumo', texto: 'Producciones con insumos consumidos.', ruta: '/produccion', descarga: ['pantalla'] },
  { id: 'compras-csv', espacio: 'admin', grupo: 'Compras', titulo: 'Compras y solicitudes en un archivo', texto: 'Hoy se consultan en pantalla; la descarga está por hacer.', descarga: [] },
];

export const RUTA_INFORMES: Record<EspacioInforme, string> = { red: '/informes', bodega: '/bodega/informes', admin: '/administracion/informes' };

/** Informes de un espacio que puede ver quien mira. */
export function informesPara(espacio: EspacioInforme, { verPlata }: { verPlata: boolean }) {
  return INFORMES.filter((i) => i.espacio === espacio && (verPlata || !i.plata));
}

export const TEXTO_DESCARGA: Record<Descarga, string> = { csv: 'Descarga CSV', imprimir: 'Imprimir', pantalla: 'Solo en pantalla' };
