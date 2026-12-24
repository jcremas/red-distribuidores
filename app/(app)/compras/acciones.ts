'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { sesion } from '@/lib/auth';

// Compras (0048). La base valida todo (permisos, estados, tolerancias); acá solo se arma el pedido.
const txt = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? '').trim();
  return v === '' ? null : v;
};
const nro = (f: FormData, k: string) => {
  const v = txt(f, k);
  return v === null ? null : Number(v.replace(/\./g, '').replace(',', '.'));
};
const ruta = (f: FormData, def: string) => {
  const v = txt(f, 'volver');
  return v && v.startsWith('/') && !v.startsWith('//') ? v : def;
};
function volver(r: string, m: { ok?: string; error?: string }): never {
  const u = new URL(r, 'http://x');
  u.searchParams.delete('ok');
  u.searchParams.delete('error');
  if (m.error) u.searchParams.set('error', m.error);
  else u.searchParams.set('ok', m.ok ?? 'Listo');
  revalidatePath('/compras', 'layout');
  redirect(u.pathname + u.search);
}
const sin = (r: string, ...k: string[]) => {
  const u = new URL(r, 'http://x');
  for (const x of k) u.searchParams.delete(x);
  return u.pathname + u.search;
};

// Renglones de un formulario: campos item_<i>_<campo>
function renglones(f: FormData, campos: string[]) {
  const out: Record<string, string | null>[] = [];
  for (let i = 0; i < 50; i++) {
    if (!campos.some((c) => f.has(`item_${i}_${c}`))) continue;
    const r: Record<string, string | null> = {};
    for (const c of campos) r[c] = txt(f, `item_${i}_${c}`);
    out.push(r);
  }
  return out;
}
const num = (v: string | null) => (v == null ? null : Number(v.replace(/\./g, '').replace(',', '.')));

export async function crearSolicitud(f: FormData) {
  const { supabase } = await sesion();
  const r = ruta(f, '/compras/solicitudes');
  const items = renglones(f, ['insumo_id', 'nombre', 'unidad', 'cantidad'])
    .filter((x) => (x.insumo_id || x.nombre) && num(x.cantidad))
    .map((x) => ({ insumo_id: x.insumo_id, nombre: x.nombre, unidad: x.unidad, cantidad: num(x.cantidad) }));
  const { data, error } = await supabase.rpc('crear_solicitud_compra', {
    p: {
      ambito: txt(f, 'ambito'), fecha_necesidad: txt(f, 'fecha_necesidad'), motivo: txt(f, 'motivo'), urgente: f.get('urgente') === 'on',
      orden_trabajo_id: txt(f, 'orden_trabajo_id'), embotellado_id: txt(f, 'embotellado_id'), items,
    },
  });
  if (error) volver(r, { error: error.message });
  volver(`/compras/solicitudes?ver=${data}`, { ok: 'Solicitud enviada para aprobar' });
}

export async function resolverSolicitud(f: FormData) {
  const { supabase } = await sesion();
  const r = ruta(f, '/compras/solicitudes');
  const decision = f.get('decision');
  if (decision !== 'aprobar' && decision !== 'rechazar') volver(r, { error: 'No se reconoció la decisión. Volvé a intentar.' });
  const aprueba = decision === 'aprobar';
  const { error } = await supabase.rpc('resolver_solicitud_compra', { p_id: txt(f, 'id'), p_aprueba: aprueba, p_respuesta: txt(f, 'respuesta') });
  volver(r, error ? { error: error.message } : { ok: aprueba ? 'Solicitud aprobada: pasa a compras' : 'Solicitud rechazada' });
}

// Un botón = una acción: no dependemos de que el formulario mande el nombre/valor del botón que se tocó.
export async function aprobarSolicitud(f: FormData) { f.set('decision', 'aprobar'); return resolverSolicitud(f); }
export async function rechazarSolicitud(f: FormData) { f.set('decision', 'rechazar'); return resolverSolicitud(f); }

export async function cancelarSolicitud(f: FormData) {
  const { supabase } = await sesion();
  const r = ruta(f, '/compras/solicitudes');
  const { error } = await supabase.rpc('cancelar_solicitud_compra', { p_id: txt(f, 'id'), p_motivo: txt(f, 'motivo') });
  volver(r, error ? { error: error.message } : { ok: 'Solicitud cancelada' });
}

export async function guardarCotizacion(f: FormData) {
  const { supabase } = await sesion();
  const r = ruta(f, '/compras/solicitudes');
  const items = renglones(f, ['item_id', 'cantidad', 'precio_unitario', 'alicuota_iva'])
    .filter((x) => x.precio_unitario)
    .map((x) => ({ item_id: x.item_id, cantidad: num(x.cantidad), precio_unitario: num(x.precio_unitario), alicuota_iva: num(x.alicuota_iva) }));
  const { error } = await supabase.rpc('guardar_cotizacion_compra', {
    p: {
      id: txt(f, 'id'), solicitud_id: txt(f, 'solicitud_id'), proveedor_id: txt(f, 'proveedor_id'), fecha: txt(f, 'fecha'),
      numero_proveedor: txt(f, 'numero_proveedor'), validez: txt(f, 'validez'), plazo_entrega_dias: nro(f, 'plazo_entrega_dias'),
      forma_pago: txt(f, 'forma_pago'), dias_pago: nro(f, 'dias_pago'), condiciones: txt(f, 'condiciones'), items,
    },
  });
  volver(error ? r : sin(r, 'cotizar'), error ? { error: error.message } : { ok: 'Cotización guardada' });
}

export async function borrarCotizacion(f: FormData) {
  const { supabase } = await sesion();
  const r = ruta(f, '/compras/solicitudes');
  const { error } = await supabase.rpc('borrar_cotizacion_compra', { p_id: txt(f, 'id') });
  volver(r, error ? { error: error.message } : { ok: 'Cotización borrada' });
}

export async function ordenDesdeCotizacion(f: FormData) {
  const { supabase } = await sesion();
  const r = ruta(f, '/compras/solicitudes');
  const { data, error } = await supabase.rpc('guardar_orden_compra', {
    p: { cotizacion_id: txt(f, 'cotizacion_id'), deposito_id: txt(f, 'deposito_id'), fecha_entrega: txt(f, 'fecha_entrega') },
  });
  if (error) volver(r, { error: error.message });
  volver(`/compras/ordenes?ver=${data}`, { ok: 'Orden de compra creada en borrador: revisala y emitila' });
}

export async function guardarOrden(f: FormData) {
  const { supabase } = await sesion();
  const r = ruta(f, '/compras/ordenes');
  const items = renglones(f, ['insumo_id', 'solicitud_item_id', 'descripcion', 'unidad', 'cantidad', 'precio_unitario', 'alicuota_iva'])
    .filter((x) => (x.insumo_id || x.descripcion) && num(x.cantidad))
    .map((x) => ({ ...x, cantidad: num(x.cantidad), precio_unitario: num(x.precio_unitario), alicuota_iva: num(x.alicuota_iva) }));
  const { data, error } = await supabase.rpc('guardar_orden_compra', {
    p: {
      id: txt(f, 'id'), proveedor_id: txt(f, 'proveedor_id'), fecha: txt(f, 'fecha'), fecha_entrega: txt(f, 'fecha_entrega'),
      deposito_id: txt(f, 'deposito_id'), lugar_entrega: txt(f, 'lugar_entrega'), forma_pago: txt(f, 'forma_pago'),
      dias_pago: nro(f, 'dias_pago'), condiciones: txt(f, 'condiciones'), notas: txt(f, 'notas'), solicitud_id: txt(f, 'solicitud_id'), items,
    },
  });
  if (error) volver(r, { error: error.message });
  volver(`/compras/ordenes?ver=${data}`, { ok: 'Orden guardada: queda por aprobar' });
}

export async function accionOrden(f: FormData) {
  const { supabase } = await sesion();
  const r = ruta(f, '/compras/ordenes');
  const id = txt(f, 'id');
  const que = txt(f, 'accion');
  let error: { message: string } | null = null;
  let ok = 'Listo';
  if (que === 'emitir') ({ error } = await supabase.rpc('emitir_orden_compra', { p_id: id })), (ok = 'Orden emitida');
  else if (que === 'enviar') ({ error } = await supabase.rpc('enviar_orden_compra', { p_id: id, p_email: txt(f, 'email') })), (ok = 'Orden enviada por email al proveedor');
  else if (que === 'anular') ({ error } = await supabase.rpc('anular_orden_compra', { p_id: id, p_motivo: txt(f, 'motivo') })), (ok = 'Orden anulada');
  else if (que === 'cerrar') ({ error } = await supabase.rpc('cerrar_orden_compra', { p_id: id, p_motivo: txt(f, 'motivo') })), (ok = 'Orden cerrada');
  else error = { message: 'No se reconoció la acción. Volvé a intentar.' };
  volver(r, error ? { error: error.message } : { ok });
}

export async function emitirOrden(f: FormData) { f.set('accion', 'emitir'); return accionOrden(f); }
export async function cerrarOrden(f: FormData) { f.set('accion', 'cerrar'); return accionOrden(f); }
export async function anularOrden(f: FormData) { f.set('accion', 'anular'); return accionOrden(f); }

export async function recibirOrden(f: FormData) {
  const { supabase } = await sesion();
  const r = ruta(f, '/compras/ordenes');
  const items = renglones(f, ['orden_item_id', 'cantidad']).filter((x) => num(x.cantidad)).map((x) => ({ orden_item_id: x.orden_item_id, cantidad: num(x.cantidad) }));
  const { error } = await supabase.rpc('recibir_orden_compra', {
    p_id: txt(f, 'id'), p: { fecha: txt(f, 'fecha'), deposito_id: txt(f, 'deposito_id'), remito: txt(f, 'remito'), notas: txt(f, 'notas'), items },
  });
  volver(error ? r : sin(r, 'recibir'), error ? { error: error.message } : { ok: 'Recepción registrada: el stock ya entró al depósito' });
}

export async function anularRecepcion(f: FormData) {
  const { supabase } = await sesion();
  const r = ruta(f, '/compras/ordenes');
  const { error } = await supabase.rpc('anular_recepcion_compra', { p_id: txt(f, 'id') });
  volver(r, error ? { error: error.message } : { ok: 'Recepción anulada (el stock salió del depósito)' });
}

export async function facturarOrden(f: FormData) {
  const { supabase } = await sesion();
  const r = ruta(f, '/compras/ordenes');
  const { error } = await supabase.rpc('facturar_orden_compra', {
    p_id: txt(f, 'id'),
    p: { numero: txt(f, 'numero'), fecha: txt(f, 'fecha'), vencimiento: txt(f, 'vencimiento'), neto: nro(f, 'neto'), iva: nro(f, 'iva'), otros: nro(f, 'otros'), aceptar_diferencia: txt(f, 'aceptar_diferencia') },
  });
  volver(error ? r : sin(r, 'facturar'), error ? { error: error.message } : { ok: 'Factura registrada: quedó pendiente de pago en la cuenta del proveedor' });
}

export async function anularFactura(f: FormData) {
  const { supabase } = await sesion();
  const r = ruta(f, '/compras/ordenes');
  const { error } = await supabase.rpc('anular_factura_compra', { p_id: txt(f, 'id') });
  volver(r, error ? { error: error.message } : { ok: 'Factura anulada' });
}

export async function guardarConfigCompras(f: FormData) {
  const { supabase } = await sesion();
  const { error } = await supabase.from('config_compras').update({
    tolerancia_factura_pct: nro(f, 'tolerancia_factura_pct'), tolerancia_recepcion_pct: nro(f, 'tolerancia_recepcion_pct'),
    monto_emision_sin_admin: nro(f, 'monto_emision_sin_admin'), dias_margen: nro(f, 'dias_margen'),
    deposito_recepcion_id: txt(f, 'deposito_recepcion_id'), condiciones_generales: txt(f, 'condiciones_generales'), updated_at: new Date().toISOString(),
  }).eq('id', 1);
  volver('/compras/configuracion', error ? { error: error.message } : { ok: 'Configuración guardada' });
}

export async function guardarDatosCompraInsumo(f: FormData) {
  const { supabase } = await sesion();
  const r = ruta(f, '/compras/necesidades');
  const { error } = await supabase.from('insumos').update({
    plazo_reposicion_dias: nro(f, 'plazo_reposicion_dias') ?? 15, lote_compra: nro(f, 'lote_compra'), proveedor_habitual_id: txt(f, 'proveedor_habitual_id'),
    stock_minimo: nro(f, 'stock_minimo') ?? 0,
  }).eq('id', txt(f, 'id'));
  volver(sin(r, 'editar'), error ? { error: error.message } : { ok: 'Datos de compra guardados' });
}

// Desde necesidades: una solicitud con los insumos tildados y la cantidad sugerida.
export async function solicitarNecesidades(f: FormData) {
  const { supabase } = await sesion();
  const ids = f.getAll('sel').map(String);
  if (!ids.length) volver('/compras/necesidades', { error: 'Tildá al menos un insumo.' });
  const items = ids.map((id) => ({ insumo_id: id, cantidad: num(txt(f, `cant_${id}`)) })).filter((x) => x.cantidad && x.cantidad > 0);
  const { data, error } = await supabase.rpc('crear_solicitud_compra', {
    p: { ambito: txt(f, 'ambito'), fecha_necesidad: txt(f, 'fecha_necesidad'), motivo: 'Reposición por necesidades de compra (stock mínimo y planificación)', items },
  });
  if (error) volver('/compras/necesidades', { error: error.message });
  volver(`/compras/solicitudes?ver=${data}`, { ok: 'Solicitud creada desde necesidades' });
}
