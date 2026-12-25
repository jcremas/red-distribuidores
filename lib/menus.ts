import type { Espacio, Grupo, Item } from '@/components/svi/shell';

// Menús de cada espacio (Red, Administración, Bodega). Los usa el layout de (app) y la prueba de navegación.
// Agregar una pantalla: sumarla al grupo que corresponde y darle ícono en components/svi/iconos.ts.
const MENU_INTERNO: Grupo[] = [
  { items: [{ href: '/', label: 'Inicio' }, { href: '/tablero', label: 'Tablero de control' }, { href: '/estadisticas', label: 'Estadísticas' }] },
  {
    titulo: 'Ventas',
    items: [
      { href: '/crm', label: 'CRM' },
      { href: '/pedidos-todos', label: 'Todos los pedidos' },
      { href: '/pedidos', label: 'Pedidos' },
      { href: '/stock-bodega', label: 'Stock de la bodega' },
      { href: '/pedidos-clientes', label: 'Pedidos de clientes' },
      { href: '/envios', label: 'Envíos y transportistas' },
      { href: '/ventas', label: 'Ventas de distribuidores' },
      { href: '/campanas', label: 'Campañas' },
      { href: '/apoyo', label: 'Apoyo comercial' },
      { href: '/material', label: 'Material descargable' },
      { href: '/referidos', label: 'Referidos' },
      { href: '/competencia', label: 'Precios de la competencia' },
    ],
  },
  {
    titulo: 'Red',
    items: [
      { href: '/distribuidores', label: 'Distribuidores' },
      { href: '/clientes', label: 'Clientes' },
      { href: '/stock', label: 'Stock en la red' },
      { href: '/conteos', label: 'Conteos y devoluciones' },
    ],
  },
  {
    titulo: 'Cobranzas',
    items: [
      { href: '/cuenta-corriente', label: 'Cuenta corriente' },
      { href: '/cuenta-corriente/a-facturar', label: 'A facturar' },
    ],
  },
];
// Configuración (productos, precios y del sistema): vive en el espacio Administración.
const SOLO_ADMIN: Item[] = [
  { href: '/crm/etapas', label: 'Etapas del CRM' },
  { href: '/usuarios', label: 'Usuarios' },
  { href: '/avisos', label: 'Avisos por email' },
  { href: '/guia-estilos', label: 'Guía de estilos' },
];

const MENU_DISTRIBUIDOR: Grupo[] = [
  { items: [{ href: '/', label: 'Inicio' }, { href: '/estadisticas', label: 'Mis estadísticas' }] },
  {
    titulo: 'Mi negocio',
    items: [
      { href: '/ventas', label: 'Mis ventas' },
      { href: '/stock', label: 'Mi stock' },
      { href: '/stock-bodega', label: 'Stock de la bodega' },
      { href: '/pedidos/tienda', label: 'Hacer un pedido' },
      { href: '/pedidos', label: 'Mis pedidos' },
      { href: '/pedidos-clientes', label: 'Pedidos de clientes' },
      { href: '/pedidos-todos', label: 'Todos los pedidos' },
      { href: '/clientes', label: 'Mis clientes' },
      { href: '/conteos', label: 'Conteos y devoluciones' },
    ],
  },
  { titulo: 'Cuenta', items: [{ href: '/cuenta-corriente', label: 'Mi cuenta corriente' }] },
  {
    titulo: 'Comercial',
    items: [
      { href: '/listas', label: 'Lista de precios' },
      { href: '/listas-clientes', label: 'Listas para clientes' },
      { href: '/campanas', label: 'Campañas vigentes' },
      { href: '/apoyo', label: 'Apoyo comercial' },
      { href: '/material', label: 'Material descargable' },
      { href: '/referidos', label: 'Referidos' },
      { href: '/competencia', label: 'Precios de la competencia' },
    ],
  },
];

// Espacio Administración (capítulo administrativo, solo internos): compras, abastecimiento, producción y finanzas.
export const PREFIJOS_ADMIN = ['/administracion', '/compras', '/proveedores', '/depositos', '/insumos', '/produccion', '/cashflow', '/pagos', '/cheques', '/comisiones', '/costos',
  '/productos', '/listas', '/listas-clientes', '/crm/etapas', '/usuarios', '/avisos', '/guia-estilos'];
function menuAdministracion(admin: boolean): Grupo[] {
  return [
    { items: [{ href: '/administracion', label: 'Inicio' }] },
    {
      titulo: 'Compras',
      items: [
        { href: '/compras', label: 'Tablero de compras' },
        { href: '/compras/solicitudes', label: 'Solicitudes de compra' },
        { href: '/compras/ordenes', label: 'Órdenes de compra' },
        { href: '/compras/recepciones', label: 'Recibir mercadería' },
        { href: '/compras/necesidades', label: 'Necesidades de compra' },
        { href: '/proveedores', label: 'Proveedores' },
        ...(admin ? [{ href: '/compras/configuracion', label: 'Configuración de compras' }] : []),
      ],
    },
    {
      titulo: 'Abastecimiento',
      items: [
        { href: '/insumos', label: 'Insumos y recetas' },
        { href: '/depositos', label: 'Depósitos' },
        { href: '/produccion', label: 'Producción' },
      ],
    },
    {
      titulo: 'Finanzas',
      items: [
        { href: '/cashflow', label: 'Cashflow' },
        { href: '/pagos', label: 'Pagos y pendientes' },
        { href: '/cheques', label: 'Cheques' },
        { href: '/comisiones', label: 'Comisiones' },
        { href: '/costos', label: 'Costos y gastos' },
      ],
    },
    {
      titulo: 'Configuración',
      items: [
        { href: '/productos', label: 'Productos' },
        { href: '/listas', label: 'Listas de precios' },
        { href: '/listas-clientes', label: 'Listas para clientes' },
        ...(admin ? SOLO_ADMIN : []),
      ],
    },
  ];
}

// Espacio Bodega: lo usan los internos (con el selector) y el enólogo y el operario (solo este espacio).
function menuBodega(interno: boolean): Grupo[] {
  return [
    { items: [{ href: '/bodega/inicio', label: 'Inicio' }, { href: '/bodega', label: 'Mapa de vasijas' }, { href: '/bodega/rio', label: 'Río del vino' }, { href: '/bodega/tablero', label: 'Tablero de la bodega' }] },
    {
      titulo: 'Elaboración',
      items: [
        { href: '/bodega/vendimia', label: 'Vendimia' },
        { href: '/bodega/vendimia/recepciones', label: 'Pesadas de uva' },
        { href: '/bodega/fermentaciones', label: 'Fermentaciones' },
      ],
    },
    {
      titulo: 'Vino',
      items: [
        { href: '/bodega/lotes', label: 'Lotes de vino' },
        { href: '/bodega/movimientos', label: 'Movimientos de vino' },
        { href: '/bodega/movimientos/nuevo', label: 'Registrar movimiento' },
        { href: '/bodega/muestras', label: 'Muestras de granel' },
        { href: '/bodega/cortes', label: 'Cortes' },
        { href: '/bodega/embotellados', label: 'Embotellado' },
      ],
    },
    {
      titulo: 'Calidad',
      items: [
        { href: '/bodega/analisis', label: 'Análisis' },
        { href: '/bodega/recomendaciones', label: 'Recomendaciones' },
      ],
    },
    {
      titulo: 'Instalaciones',
      items: [
        { href: '/bodega/vasijas', label: 'Vasijas' },
        { href: '/bodega/barricas', label: 'Barricas y rellenos' },
        { href: '/bodega/inventario', label: 'Inventario físico' },
        { href: '/bodega/establecimientos', label: 'Establecimientos' },
      ],
    },
    {
      titulo: 'Gestión',
      items: [
        { href: '/bodega/ordenes', label: 'Órdenes de trabajo' },
        { href: '/bodega/inv', label: 'Informe para el INV' },
        { href: '/bodega/insumos', label: 'Insumos de bodega' },
        { href: '/compras/solicitudes', label: 'Solicitudes de compra' },
        { href: '/compras/recepciones', label: 'Recibir mercadería' },
        ...(interno ? [{ href: '/bodega/liquidaciones', label: 'Liquidaciones de uva' }, { href: '/bodega/costos', label: 'Costos de bodega' }] : []),
        { href: '/bodega/importar', label: 'Importar planillas' },
        { href: '/bodega/sin-conexion', label: 'Cargas sin conexión' },
      ],
    },
  ];
}
// Menú "+ Registrar" de cada espacio: lleva al formulario de siempre.
const REGISTRAR_BODEGA = (enologo: boolean): Item[] => [
  { href: '/bodega/movimientos/nuevo?tipo=trasiego', label: 'Trasiego' },
  { href: '/bodega/movimientos/nuevo?tipo=merma', label: 'Merma' },
  { href: '/bodega/analisis/nuevo', label: 'Análisis' },
  { href: '/bodega/fermentaciones', label: 'Control de fermentación' },
  { href: '/bodega/vendimia/recepciones', label: 'Pesada de uva' },
  { href: '/bodega/barricas', label: 'Relleno de barricas' },
  { href: '/bodega/insumos', label: 'Uso de insumo' },
  { href: '/bodega/catas/nueva', label: 'Cata' },
  ...(enologo ? [{ href: '/bodega/ordenes?nueva=1', label: 'Orden de trabajo' }] : []),
  { href: '/compras/solicitudes?nuevo=1', label: 'Pedido de insumos' },
];
const ABAJO_BODEGA: Item[] = [
  { href: '/bodega/inicio', label: 'Inicio' },
  { href: '/bodega/lotes', label: 'Lotes de vino', corto: 'Lotes' },
  { href: '/bodega/ordenes', label: 'Órdenes de trabajo', corto: 'Órdenes' },
];
// Celular: tres accesos por espacio + «Más» (todas las secciones).
const ABAJO_RED: Item[] = [{ href: '/', label: 'Inicio' }, { href: '/pedidos', label: 'Pedidos' }, { href: '/cuenta-corriente', label: 'Cuenta corriente', corto: 'Cta. cte.' }];
const ABAJO_ADMIN: Item[] = [{ href: '/administracion', label: 'Inicio' }, { href: '/compras/ordenes', label: 'Órdenes de compra', corto: 'Órdenes' }, { href: '/pagos', label: 'Pagos y pendientes', corto: 'Pagos' }];
const ABAJO_DIST: Item[] = [{ href: '/', label: 'Inicio' }, { href: '/pedidos', label: 'Mis pedidos', corto: 'Pedidos' }, { href: '/cuenta-corriente', label: 'Mi cuenta corriente', corto: 'Mi cuenta' }];
const espacioBodega = (interno: boolean, enologo: boolean): Espacio => ({
  id: 'bodega', titulo: 'Bodega', corto: 'Bodega', inicio: '/bodega/inicio', prefijo: '/bodega', grupos: menuBodega(interno),
  registrar: REGISTRAR_BODEGA(enologo), abajo: ABAJO_BODEGA,
});

// Revendedor directo (vinoteca, restaurante): compra para su propio comercio. No vende a clientes ni tiene stock en la red.
const MENU_DIRECTO: Grupo[] = [
  { items: [{ href: '/', label: 'Inicio' }] },
  {
    titulo: 'Compras',
    items: [
      { href: '/stock-bodega', label: 'Stock de la bodega' },
      { href: '/pedidos/tienda', label: 'Hacer un pedido' },
      { href: '/pedidos', label: 'Mis pedidos' },
    ],
  },
  { titulo: 'Cuenta', items: [{ href: '/cuenta-corriente', label: 'Mi cuenta corriente' }] },
  {
    titulo: 'Comercial',
    items: [
      { href: '/listas', label: 'Lista de precios' },
      { href: '/campanas', label: 'Campañas vigentes' },
      { href: '/apoyo', label: 'Apoyo comercial' },
      { href: '/material', label: 'Material descargable' },
    ],
  },
];


export function armarEspacios({ interno, admin, enologo, soloBodega, esDirecto }: { interno: boolean; admin: boolean; enologo: boolean; soloBodega: boolean; esDirecto: boolean }): Espacio[] {
  return interno
    ? [
        {
          id: 'red', titulo: 'Red de Distribuidores', corto: 'Red', inicio: '/',
          grupos: MENU_INTERNO,
          registrar: [{ href: '/pedidos/nuevo', label: 'Pedido' }, { href: '/pagos/nuevo', label: 'Pago' }], abajo: ABAJO_RED,
        },
        {
          id: 'admin', titulo: 'Administración', corto: 'Admin', inicio: '/administracion', prefijos: PREFIJOS_ADMIN, grupos: menuAdministracion(admin),
          registrar: [{ href: '/compras/solicitudes?nuevo=1', label: 'Solicitud de compra' }, { href: '/compras/ordenes?nuevo=1', label: 'Orden de compra' }, { href: '/pagos/nuevo', label: 'Pago' }],
          abajo: ABAJO_ADMIN,
        },
        espacioBodega(true, enologo),
      ]
    : soloBodega
    ? [espacioBodega(false, enologo)]
    : [{ id: 'red', titulo: 'Red de Distribuidores', corto: 'Red', inicio: '/', grupos: esDirecto ? MENU_DIRECTO : MENU_DISTRIBUIDOR,
        registrar: [{ href: '/pedidos/tienda', label: 'Pedido' }, { href: '/pagos/nuevo', label: 'Informar un pago' }], abajo: ABAJO_DIST }];

}
