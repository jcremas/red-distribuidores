import {
  ArrowRightLeft, BadgeDollarSign, Banknote, Blend, BookOpen, Boxes, BriefcaseBusiness, Building2, Calculator, ChartLine, ChartNoAxesCombined, CirclePlus, ClipboardCheck, ClipboardList, ClipboardPlus, CloudOff, ContactRound, Cylinder, Download, Factory, FileChartColumn, FileCheck2, FilePlus2, FileSpreadsheet, Files, FlaskConical, FolderOpen, GitBranch, Grape, Grid2x2, Handshake, Home, Layers, LayoutDashboard, Library, Lightbulb, ListOrdered, ListTodo, ListTree, Mail, Megaphone, Network, Package, PackageCheck, PackagePlus, Percent, ReceiptText, Scale, ScanSearch, Settings, ShoppingBag, ShoppingCart, Store, Tags, TestTubes, Thermometer, TrendingDown, Truck, UserCog, UserPlus, Users, Wallet, Warehouse, Wine, type LucideIcon,
} from 'lucide-react';

// Registro de íconos SVI por destino (ruta), del skill Navegación SVI v2 (catálogo del repositorio).
// Lo comparten la barra expandida, la compacta, la barra inferior del celular, «Más» y Registrar.
// Destino nuevo: agregalo acá; la prueba de navegación falla si un destino del menú no tiene ícono.
const POR_RUTA: Record<string, LucideIcon> = {
  '/': Home,
  '/tablero': LayoutDashboard,
  '/estadisticas': ChartNoAxesCombined,
  '/informes': FolderOpen,
  '/administracion/informes': Library,
  '/bodega/informes': Files,
  '/crm': ContactRound,
  '/pedidos': ShoppingCart,
  '/stock-bodega': Warehouse,
  '/pedidos-clientes': ClipboardList,
  '/pedidos-todos': ShoppingCart,
  '/envios': PackageCheck,
  '/ventas': BadgeDollarSign,
  '/campanas': Megaphone,
  '/apoyo': Handshake,
  '/material': Download,
  '/referidos': UserPlus,
  '/competencia': ScanSearch,
  '/stock': Boxes,
  '/conteos': ClipboardCheck,
  '/cuenta-corriente': ReceiptText,
  '/cuenta-corriente/a-facturar': FilePlus2,
  '/distribuidores': Store,
  '/clientes': Users,
  '/productos': Package,
  '/listas': Tags,
  '/listas-clientes': ListOrdered,
  '/crm/etapas': ListTree,
  '/usuarios': UserCog,
  '/avisos': Mail,
  '/compras': LayoutDashboard,
  '/compras/solicitudes': ClipboardPlus,
  '/compras/ordenes': FileCheck2,
  '/compras/recepciones': PackageCheck,
  '/compras/necesidades': ListTodo,
  '/proveedores': Truck,
  '/compras/configuracion': Settings,
  '/insumos': FlaskConical,
  '/depositos': Warehouse,
  '/produccion': Factory,
  '/cashflow': ChartLine,
  '/pagos': Wallet,
  '/cheques': Banknote,
  '/comisiones': Percent,
  '/costos': Calculator,
  '/bodega/inicio': Home,
  '/administracion': Home,
  '/bodega': Grid2x2,
  '/bodega/rio': GitBranch,
  '/bodega/tablero': LayoutDashboard,
  '/bodega/vendimia': Grape,
  '/bodega/vendimia/recepciones': Scale,
  '/bodega/fermentaciones': Thermometer,
  '/bodega/lotes': Layers,
  '/bodega/movimientos': ArrowRightLeft,
  '/bodega/movimientos/nuevo': CirclePlus,
  '/bodega/muestras': TestTubes,
  '/bodega/cortes': Blend,
  '/bodega/embotellados': PackageCheck,
  '/bodega/analisis': FlaskConical,
  '/bodega/recomendaciones': Lightbulb,
  '/bodega/vasijas': Cylinder,
  '/bodega/barricas': Cylinder,
  '/bodega/inventario': ClipboardCheck,
  '/bodega/establecimientos': Building2,
  '/bodega/ordenes': ClipboardList,
  '/bodega/inv': FileChartColumn,
  '/bodega/insumos': PackagePlus,
  '/bodega/liquidaciones': BadgeDollarSign,
  '/bodega/costos': Calculator,
  '/bodega/importar': FileSpreadsheet,
  '/bodega/sin-conexion': CloudOff,
  '/bodega/movimientos/nuevo?tipo=trasiego': ArrowRightLeft,
  '/bodega/movimientos/nuevo?tipo=merma': TrendingDown,
  '/bodega/analisis/nuevo': FlaskConical,
  '/bodega/catas/nueva': Wine,
  '/bodega/ordenes?nueva=1': ClipboardPlus,
  '/compras/solicitudes?nuevo=1': ClipboardPlus,
  '/pedidos/nuevo': ShoppingCart,
  '/pedidos/tienda': ShoppingBag,
  '/pagos/nuevo': Wallet,
  '/compras/ordenes?nuevo=1': FilePlus2,
  '/cliente': Store,
  '/cliente/catalogo': Store,
  '/cliente/resumen': LayoutDashboard,
  '/cliente/stock': Warehouse,
  '/cliente/promociones': Megaphone,
  '/cliente/apoyo': Handshake,
  '/cliente/material': Download,
  '/cliente/pedidos/nuevo': ShoppingCart,
  '/cliente/pedidos': ShoppingCart,
  '/cliente/compras': ReceiptText,
  '/cliente/mi-cuenta': Wallet,
  '/guia-estilos': BookOpen,
};

const POR_ESPACIO: Record<string, LucideIcon> = {
  red: Network,
  admin: BriefcaseBusiness,
  bodega: Wine,
  cliente: Store,
};

// Parámetros que identifican una acción (Trasiego ≠ Merma); los demás (filtros) se ignoran.
const PARAMS_ACCION = ['tipo', 'nueva', 'nuevo'];
function claves(href: string): string[] {
  const [ruta, query = ''] = href.split('?');
  const q = new URLSearchParams(query);
  const sig = PARAMS_ACCION.filter((p) => q.has(p)).map((p) => `${p}=${q.get(p)}`).join('&');
  return sig ? [`${ruta}?${sig}`, ruta] : [ruta];
}

/** Ícono de un destino o acción del menú, por su ruta. */
export function iconoDe(href: string): LucideIcon {
  for (const k of claves(href)) if (POR_RUTA[k]) return POR_RUTA[k];
  return ListTree;
}
/** Ícono del espacio de trabajo (Red, Administración, Bodega, Portal). */
export function iconoEspacio(id: string): LucideIcon {
  return POR_ESPACIO[id] ?? Network;
}
/** Rutas sin ícono propio: la prueba de navegación exige que sea una lista vacía. */
export function sinIcono(hrefs: string[]) {
  return hrefs.filter((h) => !claves(h).some((k) => POR_RUTA[k]));
}
