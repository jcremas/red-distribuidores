const ars = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });
const num = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 });

export const pesos = (n: number | string | null | undefined) => (n == null || n === '' ? '—' : ars.format(Number(n)));
export const numero = (n: number | string | null | undefined) => (n == null || n === '' ? '—' : num.format(Number(n)));

export function fecha(d: string | null | undefined) {
  if (!d) return '—';
  const [y, m, day] = d.slice(0, 10).split('-');
  return `${day}/${m}/${y}`;
}

/** 38 botellas con caja de 6 → "6 cj + 2" */
export function cajas(unidades: number, porCaja = 6) {
  if (!porCaja || porCaja <= 1) return `${unidades} u.`;
  const c = Math.trunc(unidades / porCaja);
  const r = unidades % porCaja;
  if (c === 0) return `${r} u.`;
  return r ? `${c} cj + ${r}` : `${c} cj`;
}

export const hoy = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10); // hora Argentina
/** Fecha (AAAA-MM-DD) de hoy en Argentina más `n` días (negativo = hacia atrás). */
export const diasDesdeHoy = (n: number) => new Date(Date.parse(`${hoy()}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

export const etiquetas: Record<string, string> = {
  // Envíos y conceptos (0054, 0055)
  programado: 'Programado',
  en_viaje: 'En viaje',
  embalaje: 'Embalaje',
  urgente: 'Entrega urgente',
  // Bodega (0027)
  enologo: 'Enólogo',
  operario_bodega: 'Operario de bodega',
  saldo_inicial: 'Saldo inicial',
  trasiego: 'Trasiego',
  corte: 'Corte',
  division: 'División',
  tratamiento: 'Tratamiento',
  merma: 'Merma',
  salida: 'Salida',
  pileta: 'Pileta',
  tanque: 'Tanque',
  barrica: 'Barrica',
  huevo: 'Huevo',
  bin: 'Bin',
  cisterna: 'Cisterna',
  operativa: 'Operativa',
  en_limpieza: 'En limpieza',
  en_reparacion: 'En reparación',
  fuera_servicio: 'Fuera de servicio',
  origen: 'Origen',
  sublote: 'Sublote',
  compra: 'Compra',
  terceros: 'De terceros',
  granel: 'Granel',
  mosto: 'Mosto',
  en_fermentacion: 'En fermentación',
  vino_nuevo: 'Vino nuevo',
  en_crianza: 'En crianza',
  estabilizado: 'Estabilizado',
  listo: 'Listo',
  agotado: 'Agotado',
  tinto: 'Tinto',
  blanco: 'Blanco',
  rosado: 'Rosado',
  naranjo: 'Naranjo',
  // Vendimia (0029)
  recibida: 'Recibida',
  encubada: 'Encubada',
  anulada: 'Anulada',
  elaboracion: 'Elaboración a terceros',
  buena: 'Buena',
  regular: 'Regular',
  mala: 'Mala',
  remontaje: 'Remontaje',
  delestage: 'Délestage',
  bazuqueo: 'Bazuqueo',
  pigeage: 'Pigeage',
  inoculacion: 'Inoculación',
  agregado: 'Agregado de producto',
  descube: 'Descube',
  prensado: 'Prensado',
  cambio_dueno: 'Cambio de dueño',
  abierto: 'Abierto',
  hecha: 'Hecha',
  cancelada: 'Cancelada',
  normal: 'Normal',
  alta: 'Alta',
  baja: 'Baja',
  media: 'Media',
  relleno: 'Relleno',
  limpieza: 'Limpieza',
  control: 'Control',
  embotellado: 'Embotellado',
  costo_origen: 'Origen',
  costo_insumos: 'Insumos',
  costo_elaboracion: 'Elaboración',
  costo_guarda: 'Guarda',
  costo_financiero: 'Financiero',
  costo_otros: 'Otros',
  planificado: 'Planificado',
  aceptado: 'Aceptado',
  desistido: 'Desistido',
  envio: 'Envío',
  retira: 'Retira',
  mantenimiento: 'Mantenimiento',
  cerrado: 'Cerrado',
  varilla: 'Varilla',
  caudalimetro: 'Caudalímetro',
  visual: 'Visual',
  evaporacion: 'Evaporación',
  borras: 'Borras',
  derrame: 'Derrame',
  analisis: 'Análisis',
  filtrado: 'Filtrado',
  firme: 'Firme',
  consignacion: 'Consignación',
  solicitado: 'Solicitado',
  borrador: 'Borrador',
  confirmado: 'Confirmado',
  entregado: 'Entregado',
  anulado: 'Anulado',
  enviado: 'Enviado',
  derivado: 'Derivado al distribuidor',
  cancelado: 'Cancelado',
  material_pop: 'Material POP',
  capacitacion: 'Capacitación',
  fichas_tecnicas: 'Fichas técnicas',
  muestras: 'Muestras',
  nueva: 'Nueva',
  en_curso: 'En curso',
  resuelta: 'Resuelta',
  ficha_tecnica: 'Ficha técnica',
  foto: 'Fotos',
  logo: 'Logos',
  presentacion: 'Presentación',
  video: 'Video',
  nuevo: 'Nuevo',
  contactado: 'Contactado',
  en_negociacion: 'En negociación',
  convertido: 'Convertido',
  perdido: 'Perdido',
  informado: 'Informado',
  rechazado: 'Rechazado',
  pendiente: 'Pendiente',
  aprobado: 'Aprobado',
  ejecutado: 'Ejecutado',
  varietal: 'Varietal',
  multivarietal: 'Bi o trivarietal',
  sin_variedad: 'Corte (sin variedad en la etiqueta)',
  sin_datos: 'Sin datos',
  descartado: 'Descartado',
  factura: 'Factura',
  consumo_consignacion: 'Consignación vendida',
  faltante_consignacion: 'Faltante consignación',
  nota_credito: 'Nota de crédito',
  pago: 'Pago',
  ajuste: 'Ajuste',
  anulacion: 'Anulación',
  pagada: 'Pagada',
  parcial: 'Pago parcial',
  vencida: 'Vencida',
  entrega: 'Entrega',
  venta_cliente: 'Venta a cliente',
  devolucion: 'Devolución',
  ajuste_conteo: 'Ajuste por conteo',
  ajuste_manual: 'Ajuste manual',
  anulacion_venta: 'Anulación de venta',
  vinoteca: 'Vinoteca',
  restaurante: 'Restaurante',
  hotel: 'Hotel',
  supermercado: 'Supermercado',
  almacen: 'Almacén',
  mayorista: 'Mayorista',
  online: 'Online',
  otro: 'Otro',
  rutina: 'Rutina',
  pre_embotellado: 'Antes de embotellar',
  libre_circulacion: 'Libre circulación',
  reclamo: 'Reclamo',
  seguimiento: 'Seguimiento',
  concurso: 'Concurso',
  brillante: 'Brillante',
  limpido: 'Límpido',
  velado: 'Velado',
  turbio: 'Turbio',
  corcho_tca: 'Corcho (TCA)',
  brett: 'Brett',
  volatil: 'Volátil',
  reduccion: 'Reducción',
  oxidacion: 'Oxidación',
  microbiano: 'Microbiano',
  apto: 'Apto',
  seguir: 'Seguir',
  corregir: 'Corregir',
  descartar: 'Descartar',
  transferencia: 'Transferencia',
  deposito: 'Depósito',
  echeq: 'eCheq',
  cheque: 'Cheque',
  efectivo: 'Efectivo',
  vino: 'Vino',
  botella: 'Botella',
  etiqueta: 'Etiqueta',
  contraetiqueta: 'Contraetiqueta',
  tapon: 'Tapón',
  tapa: 'Tapa',
  capsula: 'Cápsula',
  caja: 'Caja',
  ingreso: 'Ingreso',
  produccion: 'Producción',
  consumo: 'Consumo en producción',
  traslado: 'Traslado',
  entrega_pedido: 'Entrega de pedido',
  propio: 'Propio',
  proveedor: 'En proveedor',
  prospecto_distribuidor: 'Prospecto de distribuidor',
  cliente_directo: 'Cliente directo',
  cliente_red: 'Cliente de la red',
  abierta: 'Abierta',
  ganada: 'Ganada',
  perdida: 'Perdida',
  llamada: 'Llamada',
  reunion: 'Reunión',
  visita: 'Visita',
  degustacion: 'Degustación',
  muestra: 'Envío de muestra',
  email: 'Email',
  whatsapp: 'WhatsApp',
  propuesta: 'Propuesta',
  nota: 'Nota',
  porcentaje: '% descuento',
  bonificacion: 'Bonificación',
  admin: 'Administrador',
  vendedor: 'Vendedor',
  distribuidor: 'Distribuidor',
  cliente: 'Cliente (portal)',
  distribuidores: 'Distribuidores',
  clientes_red: 'Clientes de la red',
  aprobada: 'Aprobada',
  comprada: 'Comprada',
  descartada: 'Descartada',
  en_evaluacion: 'En evaluación',
  rechazada: 'Rechazada',
  pagado: 'Pagado',
  vencido: 'Vencido',
  en_cartera: 'En cartera',
  depositado: 'Depositado',
  acreditado: 'Acreditado',
  endosado: 'Endosado',
  emitido: 'Emitido',
  debitado: 'Debitado',
  tercero: 'De terceros',
  a_cuenta: 'A cuenta',
  gasto: 'Gasto sin factura',
  sueldos: 'Sueldos',
  cargas_sociales: 'Cargas sociales',
  impuestos: 'Impuestos',
  alquiler: 'Alquiler',
  servicios: 'Servicios',
  prestamo: 'Préstamo',
  tarjeta: 'Tarjeta',
  honorarios: 'Honorarios',
  flete: 'Flete',
  comisiones: 'Comisiones',
  bancarios: 'Gastos bancarios',
  retiro: 'Retiro de socios',
  unica: 'Una sola vez',
  semanal: 'Semanal',
  quincenal: 'Cada 2 semanas',
  mensual: 'Mensual',
  bimestral: 'Bimestral',
  trimestral: 'Trimestral',
  semestral: 'Semestral',
  anual: 'Anual',
  banco: 'Banco',
  billetera: 'Billetera virtual',
  inversion: 'Inversión',
  venta: 'Venta',
  aporte: 'Aporte de socios',
  reintegro: 'Reintegro',
  cobros: 'Cobro de facturas',
  cheques_terceros: 'Cheques de terceros',
  otros_ingresos: 'Otros ingresos',
  proveedores: 'Facturas de proveedores',
  pendientes: 'Pendientes de pago',
  cheques_propios: 'Cheques propios',
};
export const et = (k: string | null | undefined) => (k ? etiquetas[k] ?? k : '—');

export const CANALES = ['vinoteca', 'restaurante', 'hotel', 'supermercado', 'almacen', 'mayorista', 'online', 'otro'];
export const MEDIOS = ['transferencia', 'deposito', 'echeq', 'cheque', 'efectivo', 'otro'];

export const UNIDADES = ['u', 'L', 'kg', 'm'];
/** 1234.5 → "1.234,5" (cantidades de insumos) */
export const cant = (n: number | string | null | undefined) =>
  n == null || n === '' ? '—' : new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 }).format(Number(n));

export const TIPOS_CUENTA = ['prospecto_distribuidor', 'cliente_directo', 'cliente_red', 'distribuidor', 'otro'];
export const CATEGORIAS_PAGO = ['sueldos', 'cargas_sociales', 'impuestos', 'alquiler', 'servicios', 'prestamo', 'tarjeta', 'honorarios', 'flete', 'comisiones', 'bancarios', 'retiro', 'otro'];
export const FRECUENCIAS = ['unica', 'mensual', 'semanal', 'quincenal', 'bimestral', 'trimestral', 'semestral', 'anual'];
export const TIPOS_ACTIVIDAD = ['llamada', 'reunion', 'visita', 'degustacion', 'muestra', 'email', 'whatsapp', 'propuesta', 'nota', 'otro'];
export const TIPOS_APOYO = ['degustacion', 'material_pop', 'capacitacion', 'fichas_tecnicas', 'muestras', 'otro'];
export const TIPOS_RECURSO = ['ficha_tecnica', 'foto', 'logo', 'presentacion', 'video', 'otro'];

// Bodega (0027)
export const TIPOS_VASIJA = ['pileta', 'tanque', 'barrica', 'huevo', 'bin', 'cisterna', 'otro'];
export const ESTADOS_VASIJA = ['operativa', 'en_limpieza', 'en_reparacion', 'fuera_servicio'];
export const ESTADOS_LOTE = ['mosto', 'en_fermentacion', 'vino_nuevo', 'en_crianza', 'estabilizado', 'listo', 'agotado'];
export const COLORES_VINO = ['tinto', 'blanco', 'rosado', 'naranjo'];
export const REGIMENES = ['propio', 'compra', 'terceros', 'granel'];
export const TIPOS_ORDEN = ['trasiego', 'relleno', 'limpieza', 'analisis', 'tratamiento', 'control', 'embotellado', 'mantenimiento', 'otro'];
export const PRIORIDADES = ['baja', 'normal', 'alta'];
export const METODOS_MEDICION = ['varilla', 'caudalimetro', 'visual', 'otro'];
export const TIPOS_MERMA = ['evaporacion', 'borras', 'derrame', 'analisis', 'filtrado', 'otro'];
export const TIPOS_MOV_VINO = ['ingreso', 'trasiego', 'corte', 'division', 'tratamiento', 'merma', 'salida', 'ajuste', 'saldo_inicial'];
export const REGIMENES_UVA = ['propio', 'compra', 'terceros'];
export const SANIDADES = ['buena', 'regular', 'mala'];
export const MOTIVOS_ANALISIS = ['rutina', 'corte', 'pre_embotellado', 'libre_circulacion', 'reclamo', 'otro'];
export const MOTIVOS_CATA = ['seguimiento', 'corte', 'pre_embotellado', 'concurso', 'otro'];
export const LIMPIDECES = ['brillante', 'limpido', 'velado', 'turbio'];
export const DEFECTOS_CATA = ['corcho_tca', 'brett', 'volatil', 'reduccion', 'oxidacion', 'microbiano', 'otro'];
export const ETAPAS_MUESTRA = ['recibida', 'en_evaluacion', 'aprobada', 'rechazada', 'comprada', 'descartada'];
export const DICTAMENES = ['apto', 'seguir', 'corregir', 'descartar'];
export const LABORES = ['remontaje', 'delestage', 'bazuqueo', 'pigeage', 'inoculacion', 'agregado', 'descube', 'prensado', 'otro'];
export const kg = (n: number | string | null | undefined) => (n == null || n === '' ? '—' : `${num.format(Number(n))} kg`);
export const litros = (n: number | string | null | undefined) => (n == null || n === '' ? '—' : `${num.format(Number(n))} L`);

// Número con formato es-AR y opciones propias (decimales, moneda). Para los casos comunes usar numero, pesos, litros, kg.
export const nf = (n: number | string | null | undefined, opciones?: Intl.NumberFormatOptions) =>
  n == null || n === '' ? '—' : Number(n).toLocaleString('es-AR', opciones);
// Fecha y hora con formato es-AR (hora de Argentina).
export const fechaLocal = (d: Date | string | number, opciones?: Intl.DateTimeFormatOptions) =>
  new Date(d).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', ...opciones });
