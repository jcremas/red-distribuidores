import {
  Activity, ArrowRightLeft, BadgePercent, Banknote, BarChart3, Barrel, BookOpen, Box, Boxes, Briefcase, Building2, Calculator,
  CalendarClock, CircleDollarSign, ClipboardCheck, ClipboardList, Combine, Contact, CreditCard, Download, Droplets, Factory,
  FileSpreadsheet, FileText, FlaskConical, FlaskRound, Gauge, GitMerge, Grape, Grid2x2, HandCoins, HandHelping, Handshake, Home,
  Landmark, LayoutDashboard, LineChart, ListChecks, Mail, Map, Megaphone, Microscope, Package, PackageCheck, PackageSearch,
  Palette, Receipt, Repeat, Route, Scale, Settings, Share2, ShieldCheck, ShoppingCart, Sparkles, Store, Swords, Tags, Thermometer,
  TrendingDown, Truck, Upload, UserCog, Users, Wallet, Warehouse, Waves, Wheat, WifiOff, Wine, type LucideIcon,
} from 'lucide-react';

// Un icono por destino del menú (por etiqueta). Lo usan la barra lateral (también compacta), la barra inferior y «Más».
const POR_ETIQUETA: Record<string, LucideIcon> = {
  Inicio: Home, Panel: Home, 'Tablero de control': LayoutDashboard, Estadísticas: BarChart3, 'Mis estadísticas': BarChart3,
  CRM: Contact, Pedidos: ShoppingCart, 'Mis pedidos': ShoppingCart, 'Hacer pedido': ShoppingCart, 'Stock visible para la red': Warehouse,
  'Stock de la bodega': Warehouse, 'Pedidos de clientes': Store, 'Ventas de distribuidores': Receipt, 'Registrar ventas': Receipt,
  Campañas: Megaphone, 'Campañas vigentes': Megaphone, 'Promociones vigentes': BadgePercent, Promociones: BadgePercent,
  'Apoyo comercial': HandHelping, 'Material descargable': Download, Material: Download, Referidos: Share2, Competencia: Swords,
  'Precios competencia': Swords, 'Stock en la red': Boxes, 'Mi stock': Boxes, 'Conteos y devoluciones': ListChecks,
  'Conteo y devoluciones': ListChecks, 'Cuenta corriente': Wallet, 'Mi cuenta corriente': Wallet, 'A facturar': FileText,
  Distribuidores: Truck, Clientes: Users, 'Mis clientes': Users, Productos: Package, 'Listas de precios': Tags, 'Lista de precios': Tags,
  'Listas de clientes': Tags, 'Listas para mis clientes': Tags, 'Catálogo y precios': Tags, 'Mis compras': Receipt,
  'Etapas del CRM': Route, Usuarios: UserCog, 'Avisos por email': Mail,
  'Tablero de compras': LayoutDashboard, 'Solicitudes de compra': ClipboardCheck, 'Órdenes de compra': FileText,
  'Recibir mercadería': PackageCheck, 'Necesidades de compra': PackageSearch, Proveedores: Briefcase, 'Configuración de compras': Settings,
  'Insumos y recetas': FlaskRound, Depósitos: Warehouse, Producción: Factory, Cashflow: LineChart, 'Pagos y pendientes': CreditCard,
  Cheques: Banknote, Comisiones: HandCoins, 'Costos y gastos': Calculator,
  Mapa: Grid2x2, 'Río del vino': Waves, Tablero: Gauge, Vendimia: Grape, 'Pesadas de uva': Scale, Fermentaciones: Thermometer,
  'Lotes de vino': Wine, 'Movimientos de vino': ArrowRightLeft, 'Registrar movimiento': ArrowRightLeft, 'Muestras de granel': FlaskConical,
  Cortes: GitMerge, Embotellado: Wine, 'Análisis y catas': Microscope, Recomendaciones: Sparkles, Vasijas: Droplets,
  'Barricas y rellenos': Barrel, 'Inventario físico': ListChecks, Establecimientos: Building2, 'Órdenes de trabajo': ClipboardList,
  'Informe para el INV': ShieldCheck, 'Insumos de bodega': Box, 'Pedidos de insumos': ShoppingCart, 'Liquidaciones de uva': Wheat,
  Costos: CircleDollarSign, 'Importar planillas': Upload, 'Cargas sin conexión': WifiOff, 'Guía de estilos': Palette,
  // Registrar
  Trasiego: ArrowRightLeft, Merma: TrendingDown, Análisis: Microscope, 'Control de fermentación': Thermometer, 'Pesada de uva': Scale,
  'Relleno de barricas': Barrel, 'Uso de insumo': FlaskRound, Cata: Wine, 'Orden de trabajo': ClipboardList, 'Pedido de insumos': ShoppingCart,
  Pedido: ShoppingCart, Pago: CreditCard, 'Informar un pago': CreditCard, 'Solicitud de compra': ClipboardCheck, 'Orden de compra': FileText,
};

export function iconoDe(etiqueta: string): LucideIcon {
  return POR_ETIQUETA[etiqueta] ?? (/(stock|depósito)/i.test(etiqueta) ? Warehouse : /(pago|cobr)/i.test(etiqueta) ? CreditCard
    : /(compra|pedido)/i.test(etiqueta) ? ShoppingCart : /(informe|planilla)/i.test(etiqueta) ? FileSpreadsheet
    : /(costo|precio)/i.test(etiqueta) ? Calculator : /(orden)/i.test(etiqueta) ? ClipboardList : /(vino|lote)/i.test(etiqueta) ? Wine
    : /(combin|corte)/i.test(etiqueta) ? Combine : /(agenda|plan)/i.test(etiqueta) ? CalendarClock : /(acuerdo)/i.test(etiqueta) ? Handshake
    : /(estad|gráf)/i.test(etiqueta) ? Activity : /(repet)/i.test(etiqueta) ? Repeat : /(ayuda|guía)/i.test(etiqueta) ? BookOpen
    : /(banco)/i.test(etiqueta) ? Landmark : /(mapa)/i.test(etiqueta) ? Map : Box);
}
