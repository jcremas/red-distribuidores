import { ColaBodega, ContextoCola, RegistrarSW } from '@/components/sin-conexion';
import { redirect } from 'next/navigation';
import { sesion } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { Shell, type Espacio, type Grupo, type Item } from '@/components/svi/shell';
import { buscarGlobal } from './buscar';
import { alarmasCompras } from '@/lib/alarmas-compras';
import { et } from '@/lib/format';

async function salir() {
  'use server';
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}

const MENU_INTERNO: Grupo[] = [
  { items: [{ href: '/', label: 'Panel' }, { href: '/tablero', label: 'Tablero de control' }, { href: '/estadisticas', label: 'Estadísticas' }] },
  {
    titulo: 'Ventas',
    items: [
      { href: '/crm', label: 'CRM' },
      { href: '/pedidos', label: 'Pedidos' },
      { href: '/stock-bodega', label: 'Stock visible para la red' },
      { href: '/pedidos-clientes', label: 'Pedidos de clientes' },
      { href: '/ventas', label: 'Ventas de distribuidores' },
      { href: '/campanas', label: 'Campañas' },
      { href: '/apoyo', label: 'Apoyo comercial' },
      { href: '/material', label: 'Material descargable' },
      { href: '/referidos', label: 'Referidos' },
      { href: '/competencia', label: 'Competencia' },
    ],
  },
  {
    titulo: 'Red',
    items: [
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
  {
    titulo: 'Configuración',
    items: [
      { href: '/distribuidores', label: 'Distribuidores' },
      { href: '/clientes', label: 'Clientes' },
      { href: '/productos', label: 'Productos' },
      { href: '/listas', label: 'Listas de precios' },
      { href: '/listas-clientes', label: 'Listas de clientes' },
    ],
  },
];
const SOLO_ADMIN: Item[] = [
  { href: '/crm/etapas', label: 'Etapas del CRM' },
  { href: '/usuarios', label: 'Usuarios' },
  { href: '/avisos', label: 'Avisos por email' },
];

const MENU_DISTRIBUIDOR: Grupo[] = [
  { items: [{ href: '/', label: 'Inicio' }, { href: '/estadisticas', label: 'Mis estadísticas' }] },
  {
    titulo: 'Mi negocio',
    items: [
      { href: '/ventas', label: 'Registrar ventas' },
      { href: '/stock', label: 'Mi stock' },
      { href: '/stock-bodega', label: 'Stock de la bodega' },
      { href: '/pedidos', label: 'Mis pedidos' },
      { href: '/pedidos-clientes', label: 'Pedidos de clientes' },
      { href: '/clientes', label: 'Mis clientes' },
      { href: '/conteos', label: 'Conteo y devoluciones' },
    ],
  },
  { titulo: 'Cuenta', items: [{ href: '/cuenta-corriente', label: 'Mi cuenta corriente' }] },
  {
    titulo: 'Comercial',
    items: [
      { href: '/listas', label: 'Lista de precios' },
      { href: '/listas-clientes', label: 'Listas para mis clientes' },
      { href: '/campanas', label: 'Campañas vigentes' },
      { href: '/apoyo', label: 'Apoyo comercial' },
      { href: '/material', label: 'Material descargable' },
      { href: '/referidos', label: 'Referidos' },
      { href: '/competencia', label: 'Precios competencia' },
    ],
  },
];

// Espacio Administración (capítulo administrativo, solo internos): compras, abastecimiento, producción y finanzas.
const PREFIJOS_ADMIN = ['/compras', '/proveedores', '/depositos', '/insumos', '/produccion', '/cashflow', '/pagos', '/cheques', '/comisiones', '/costos'];
function menuAdministracion(admin: boolean): Grupo[] {
  return [
    { items: [{ href: '/compras', label: 'Tablero de compras' }] },
    {
      titulo: 'Compras',
      items: [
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
  ];
}

// Espacio Bodega: lo usan los internos (con el selector) y el enólogo y el operario (solo este espacio).
function menuBodega(interno: boolean): Grupo[] {
  return [
    { items: [{ href: '/bodega/inicio', label: 'Inicio' }, { href: '/bodega', label: 'Mapa' }, { href: '/bodega/rio', label: 'Río del vino' }, { href: '/bodega/tablero', label: 'Tablero' }] },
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
        { href: '/bodega/analisis', label: 'Análisis y catas' },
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
        { href: '/compras/solicitudes', label: 'Pedidos de insumos' },
        { href: '/compras/recepciones', label: 'Recibir mercadería' },
        ...(interno ? [{ href: '/bodega/liquidaciones', label: 'Liquidaciones de uva' }, { href: '/bodega/costos', label: 'Costos' }] : []),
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
const ABAJO_RED: Item[] = [{ href: '/', label: 'Panel', corto: 'Inicio' }, { href: '/pedidos', label: 'Pedidos' }, { href: '/cuenta-corriente', label: 'Cuenta corriente', corto: 'Cta. cte.' }];
const ABAJO_ADMIN: Item[] = [{ href: '/compras', label: 'Tablero de compras', corto: 'Compras' }, { href: '/compras/ordenes', label: 'Órdenes de compra', corto: 'Órdenes' }, { href: '/pagos', label: 'Pagos y pendientes', corto: 'Pagos' }];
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
      { href: '/pedidos/nuevo', label: 'Hacer pedido' },
      { href: '/pedidos', label: 'Mis pedidos' },
    ],
  },
  { titulo: 'Cuenta', items: [{ href: '/cuenta-corriente', label: 'Mi cuenta corriente' }] },
  {
    titulo: 'Comercial',
    items: [
      { href: '/listas', label: 'Lista de precios' },
      { href: '/campanas', label: 'Promociones vigentes' },
      { href: '/apoyo', label: 'Apoyo comercial' },
      { href: '/material', label: 'Material descargable' },
    ],
  },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { supabase, user, perfil, interno, esDistribuidor, esDirecto, esCliente, distribuidor, admin, soloBodega, veBodega, enologo } = await sesion();
  // Los clientes de la red tienen su propio portal
  if (esCliente) redirect('/cliente');

  if (!interno && !esDistribuidor && !soloBodega) {
    return (
      <main className="flex min-h-screen items-center justify-center p-6">
        <div className="max-w-md rounded-xl border border-neutral-200 bg-white p-8 text-center">
          <h1 className="text-lg font-semibold">Tu usuario está pendiente de habilitación</h1>
          <p className="mt-2 text-sm text-neutral-600">
            Ingresaste como {perfil.email}. Un administrador tiene que asignarte un rol para que puedas usar la aplicación.
          </p>
          <form action={salir} className="mt-6">
            <button className="btn-sec">Salir</button>
          </form>
        </div>
      </main>
    );
  }

  let sub = et(perfil.rol);
  if (esDistribuidor) sub = distribuidor?.razon_social ?? (esDirecto ? 'Cliente' : 'Distribuidor');
  const espacios: Espacio[] = interno
    ? [
        {
          id: 'red', titulo: 'Red de Distribuidores', corto: 'Red', inicio: '/',
          grupos: MENU_INTERNO.map((g) => (g.titulo === 'Configuración' && admin ? { ...g, items: [...g.items, ...SOLO_ADMIN] } : g)),
          registrar: [{ href: '/pedidos/nuevo', label: 'Pedido' }, { href: '/pagos/nuevo', label: 'Pago' }], abajo: ABAJO_RED,
        },
        {
          id: 'admin', titulo: 'Administración', corto: 'Admin', inicio: '/compras', prefijos: PREFIJOS_ADMIN, grupos: menuAdministracion(admin),
          registrar: [{ href: '/compras/solicitudes?nuevo=1', label: 'Solicitud de compra' }, { href: '/compras/ordenes?nuevo=1', label: 'Orden de compra' }, { href: '/pagos/nuevo', label: 'Pago' }],
          abajo: ABAJO_ADMIN,
        },
        espacioBodega(true, enologo),
      ]
    : soloBodega
    ? [espacioBodega(false, enologo)]
    : [{ id: 'red', titulo: 'Red de Distribuidores', corto: 'Red', inicio: '/', grupos: esDirecto ? MENU_DIRECTO : MENU_DISTRIBUIDOR,
        registrar: [{ href: '/pedidos/nuevo', label: 'Pedido' }, { href: '/pagos/nuevo', label: 'Informar un pago' }], abajo: ABAJO_DIST }];

  // Campana: alarmas de la red (v_alertas) y de la bodega (recomendaciones sin orden y órdenes vencidas)
  const [{ count: cRed }, { count: cRec }, { count: cOrd }, compras] = await Promise.all([
    interno || esDistribuidor ? supabase.from('v_alertas').select('*', { count: 'exact', head: true }) : Promise.resolve({ count: 0 }),
    veBodega ? supabase.from('v_recomendaciones').select('*', { count: 'exact', head: true }).eq('vigente', true).is('orden_id', null) : Promise.resolve({ count: 0 }),
    veBodega ? supabase.from('v_ordenes_trabajo').select('*', { count: 'exact', head: true }).eq('vencida', true).in('estado', ['pendiente', 'en_curso']) : Promise.resolve({ count: 0 }),
    alarmasCompras(supabase, { interno, admin, enologo, uid: user.id }),
  ]);
  const alarmas = { cantidad: (cRed ?? 0) + (cRec ?? 0) + (cOrd ?? 0) + compras.length, href: '/alarmas' };

  return (
    <Shell espacios={espacios} nombre={perfil.nombre} sub={sub} salir={salir} buscar={buscarGlobal} alarmas={alarmas}>
      {veBodega ? <ContextoCola uid={perfil.id}>{children}</ContextoCola> : children}
      {veBodega && (
        <>
          <ContextoCola uid={perfil.id}><ColaBodega uid={perfil.id} /></ContextoCola>
          <RegistrarSW />
        </>
      )}
    </Shell>
  );
}
