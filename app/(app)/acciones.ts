'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { sesion, sesionInterna } from '@/lib/auth';
import { hoy as hoyAR, nf } from '@/lib/format';
import { createAdminClient } from '@/lib/supabase/server';

// ---------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------
const txt = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? '').trim();
  return v === '' ? null : v;
};
const nro = (f: FormData, k: string) => {
  const v = txt(f, k);
  return v === null ? null : Number(v.replace(',', '.'));
};
const bool = (f: FormData, k: string) => f.get(k) === 'on' || f.get(k) === 'true';
const items = (f: FormData) => JSON.parse(String(f.get('items') || '[]'));

function volver(ruta: string, r: { ok?: string; error?: string }): never {
  const sep = ruta.includes('?') ? '&' : '?';
  revalidatePath('/', 'layout');
  redirect(r.error ? `${ruta}${sep}error=${encodeURIComponent(r.error)}` : `${ruta}${sep}ok=${encodeURIComponent(r.ok ?? 'Listo')}`);
}
const volverA = (f: FormData, porDefecto: string) => {
  const v = txt(f, 'volver');
  return v && v.startsWith('/') && !v.startsWith('//') ? v : porDefecto; // solo rutas internas
};
const err = (e: { message: string } | null) => (e ? traducir(e.message) : undefined);
function traducir(m: string) {
  if (m.includes('row-level security')) return 'No tenés permiso para esta operación.';
  if (m.includes('duplicate key')) return 'Ya existe un registro con ese dato (SKU, CUIT o nombre repetido).';
  if (m.includes('campanas_check1')) return 'Indicá el % de descuento de la campaña.';
  if (m.includes('campanas_check2')) return 'Indicá N (unidades que paga) y M (sin cargo).';
  if (m.includes('campanas_check"')) return 'La fecha "Hasta" no puede ser anterior a "Desde".';
  if (m.includes('violates check constraint')) return 'Hay un dato fuera de rango o incompleto. Revisá el formulario.';
  return m;
}

// ---------------------------------------------------------------------
// Distribuidores
// ---------------------------------------------------------------------
export async function guardarDistribuidor(f: FormData) {
  const { supabase } = await sesion();
  const id = txt(f, 'id');
  const datos = {
    razon_social: txt(f, 'razon_social'),
    tipo: txt(f, 'tipo') === 'revendedor_directo' ? 'revendedor_directo' : 'distribuidor',
    nombre_fantasia: txt(f, 'nombre_fantasia'),
    cuit: txt(f, 'cuit'),
    zona: txt(f, 'zona'),
    provincia: txt(f, 'provincia'),
    localidad: txt(f, 'localidad'),
    direccion: txt(f, 'direccion'),
    contacto: txt(f, 'contacto'),
    telefono: txt(f, 'telefono'),
    email: txt(f, 'email'),
    lista_precio_id: txt(f, 'lista_precio_id'),
    vendedor_id: txt(f, 'vendedor_id'),
    dias_pago: nro(f, 'dias_pago') ?? 30,
    limite_credito: nro(f, 'limite_credito') ?? 0,
    cobertura_objetivo_dias: nro(f, 'cobertura_objetivo_dias') ?? 30,
    activo: id ? bool(f, 'activo') : true,
    ...(id ? { muestra_stock: bool(f, 'muestra_stock') } : {}), // 0056: arranca apagado
    notas: txt(f, 'notas'),
  };
  if (id) {
    const { error } = await supabase.from('distribuidores').update(datos).eq('id', id);
    volver(`/distribuidores/${id}`, { error: err(error), ok: 'Datos guardados' });
  }
  const { data, error } = await supabase.from('distribuidores').insert(datos).select('id').single();
  if (error) volver('/distribuidores', { error: err(error) });
  volver(`/distribuidores/${data!.id}`, { ok: 'Distribuidor creado' });
}

export async function guardarObjetivo(f: FormData) {
  const { supabase } = await sesion();
  const d = txt(f, 'distribuidor_id')!;
  const { error } = await supabase.from('objetivos').upsert({
    distribuidor_id: d,
    periodo: `${txt(f, 'mes')}-01`,
    unidades_objetivo: nro(f, 'unidades_objetivo') ?? 0,
  });
  volver(`/distribuidores/${d}`, { error: err(error), ok: 'Objetivo guardado' });
}

export async function registrarActividad(f: FormData) {
  const { supabase, user } = await sesion();
  const d = txt(f, 'distribuidor_id');
  const { error } = await supabase.from('actividades').insert({
    distribuidor_id: d,
    cliente_id: txt(f, 'cliente_id'),
    fecha: txt(f, 'fecha') ?? undefined,
    tipo: txt(f, 'tipo') ?? 'visita',
    descripcion: txt(f, 'descripcion'),
    realizado_por: user.id,
  });
  volver(volverA(f, `/distribuidores/${d}`), { error: err(error), ok: 'Actividad registrada' });
}

// ---------------------------------------------------------------------
// Productos y listas de precios
// ---------------------------------------------------------------------
export async function guardarProducto(f: FormData) {
  const { supabase } = await sesion();
  const id = txt(f, 'id');
  const datos = {
    sku: txt(f, 'sku'),
    nombre: txt(f, 'nombre'),
    marca: txt(f, 'marca'),
    linea: txt(f, 'linea'),
    varietal: txt(f, 'varietal'),
    formato_ml: nro(f, 'formato_ml') ?? 750,
    unidades_por_caja: nro(f, 'unidades_por_caja') ?? 6,
    codigo_barras: txt(f, 'codigo_barras'),
    activo: id ? bool(f, 'activo') : true,
    color: txt(f, 'color'),
    descripcion_tienda: txt(f, 'descripcion_tienda'),
    cartel_tienda: txt(f, 'cartel_tienda'), // 0056
    stock_minimo: nro(f, 'stock_minimo'),
    en_tienda: f.get('en_tienda') ? true : false, // 0057: borrador = no aparece en las tiendas
    imagen_alt: txt(f, 'imagen_alt'),
    // ficha del vino (0063): todo opcional; vacío = la tienda no muestra esa parte
    cosecha: nro(f, 'cosecha'),
    graduacion: nro(f, 'graduacion'),
    crianza: txt(f, 'crianza'),
    notas_cata: txt(f, 'notas_cata'),
    maridaje: txt(f, 'maridaje'),
    destacado: f.get('destacado') ? true : false,
    novedad_hasta: txt(f, 'novedad_hasta'),
    // foto (0050): una nueva reemplaza; "quitar" la borra; si no, queda la que estaba
    ...(txt(f, 'imagen') ? { imagen: txt(f, 'imagen'), imagen_original: txt(f, 'imagen_original'), imagen_miniatura: txt(f, 'imagen_miniatura') } : f.get('quitar_imagen') ? { imagen: null, imagen_original: null, imagen_miniatura: null } : {}),
  };
  const { error } = id
    ? await supabase.from('productos').update(datos).eq('id', id)
    : await supabase.from('productos').insert(datos);
  volver('/productos', { error: err(error), ok: id ? 'Producto actualizado' : 'Producto creado' });
}

export async function crearLista(f: FormData) {
  const { supabase } = await sesion();
  const copiarDe = txt(f, 'copiar_de');
  const { data, error } = await supabase
    .from('listas_precio')
    .insert({ nombre: txt(f, 'nombre'), vigente_desde: txt(f, 'vigente_desde') ?? undefined, es_base: bool(f, 'es_base'), notas: txt(f, 'notas') })
    .select('id')
    .single();
  if (error) volver('/listas', { error: err(error) });
  if (copiarDe) {
    const { data: its } = await supabase.from('lista_precio_items').select('producto_id, precio_distribuidor, precio_sugerido_mayorista, precio_sugerido_publico').eq('lista_id', copiarDe);
    if (its?.length) await supabase.from('lista_precio_items').insert(its.map((i) => ({ ...i, lista_id: data!.id })));
  }
  volver(`/listas/${data!.id}`, { ok: 'Lista creada' });
}

export async function guardarPrecios(f: FormData) {
  const { supabase } = await sesion();
  const lista = txt(f, 'lista_id')!;
  const productos = String(f.get('productos') || '').split(',').filter(Boolean);
  const filas = productos
    .map((p) => ({
      lista_id: lista,
      producto_id: p,
      precio_distribuidor: nro(f, `d_${p}`),
      precio_sugerido_mayorista: nro(f, `m_${p}`),
      precio_sugerido_publico: nro(f, `p_${p}`),
    }))
    .filter((r) => r.precio_distribuidor !== null);
  const { error } = await supabase.from('lista_precio_items').upsert(filas);
  await supabase
    .from('listas_precio')
    .update({ nombre: txt(f, 'nombre') ?? undefined, vigente_desde: txt(f, 'vigente_desde') ?? undefined, es_base: bool(f, 'es_base'), activa: bool(f, 'activa'), notas: txt(f, 'notas') })
    .eq('id', lista);
  volver(`/listas/${lista}`, { error: err(error), ok: 'Precios guardados' });
}

export async function aumentarLista(f: FormData) {
  const { supabase } = await sesion();
  const lista = txt(f, 'lista_id')!;
  const { error } = await supabase.rpc('aumentar_lista', { p_lista: lista, p_pct: nro(f, 'pct'), p_redondeo: nro(f, 'redondeo') ?? 10 });
  volver(`/listas/${lista}`, { error: err(error), ok: `Aumento del ${txt(f, 'pct')}% aplicado` });
}

// ---------------------------------------------------------------------
// Listas de precios para clientes (0024): cada distribuidor tiene las suyas
// (Vinotecas, Supermercados…); las editan la bodega y el distribuidor.
// Cada cambio queda en el historial (trigger).
// ---------------------------------------------------------------------
export async function crearListaCliente(f: FormData) {
  const { supabase, interno } = await sesion();
  const nombre = txt(f, 'nombre');
  if (!nombre) volver('/listas-clientes', { error: 'Poné un nombre para la lista' });
  if (interno && !txt(f, 'distribuidor_id')) volver('/listas-clientes', { error: 'Elegí de qué distribuidor es la lista' });
  const { data, error } = await supabase
    .from('listas_cliente')
    // el distribuidor lo completa la base si quien crea es un distribuidor
    .insert({ nombre, notas: txt(f, 'notas'), distribuidor_id: txt(f, 'distribuidor_id') ?? undefined })
    .select('id, distribuidor_id')
    .single();
  if (error) {
    volver('/listas-clientes', { error: error.message.includes('listas_cliente_nombre') ? 'Ese distribuidor ya tiene una lista con ese nombre' : err(error) });
  }
  // Punto de partida: otra lista de clientes, o el sugerido mayorista de la lista del distribuidor
  const base = txt(f, 'base');
  const pct = nro(f, 'pct') ?? 0;
  const ajustar = (n: number | null) => (n == null ? null : Math.round(Number(n) * (1 + pct / 100) * 100) / 100);
  if (base?.startsWith('modelo:')) {
    // Desde un modelo de la bodega: los precios los calcula la base
    const { data: n, error: e2 } = await supabase.rpc('aplicar_modelo_lista', { p_lista: data!.id, p_modelo: base.slice(7) });
    volver(`/listas-clientes/${data!.id}`, { error: err(e2), ok: `Lista creada desde el modelo con ${n ?? 0} productos` });
  }
  let filas: { lista_id: string; producto_id: string; precio: number; precio_publico: number | null }[] = [];
  if (base === 'mayorista') {
    const { data: d } = await supabase.from('distribuidores').select('lista_precio_id').eq('id', data!.distribuidor_id).single();
    if (d?.lista_precio_id) {
      const { data: its } = await supabase.from('lista_precio_items').select('producto_id, precio_sugerido_mayorista, precio_sugerido_publico').eq('lista_id', d.lista_precio_id);
      filas = (its ?? [])
        .filter((i) => i.precio_sugerido_mayorista != null)
        .map((i) => ({ lista_id: data!.id, producto_id: i.producto_id, precio: ajustar(i.precio_sugerido_mayorista)!, precio_publico: i.precio_sugerido_publico }));
    }
  } else if (base) {
    const { data: its } = await supabase.from('lista_cliente_items').select('producto_id, precio, precio_publico').eq('lista_id', base);
    filas = (its ?? []).map((i) => ({ lista_id: data!.id, producto_id: i.producto_id, precio: ajustar(i.precio)!, precio_publico: i.precio_publico }));
  }
  if (filas.length) {
    const { error: e2 } = await supabase.from('lista_cliente_items').insert(filas);
    if (e2) volver(`/listas-clientes/${data!.id}`, { error: err(e2) });
  }
  volver(`/listas-clientes/${data!.id}`, { ok: filas.length ? `Lista creada con ${filas.length} productos` : 'Lista creada: cargá los precios' });
}

export async function guardarListaCliente(f: FormData) {
  const { supabase } = await sesion();
  const lista = txt(f, 'lista_id')!;
  const ruta = `/listas-clientes/${lista}`;
  const productos = String(f.get('productos') || '').split(',').filter(Boolean);
  const { data: actuales } = await supabase.from('lista_cliente_items').select('producto_id, precio, precio_publico').eq('lista_id', lista);
  const tenia = new Map((actuales ?? []).map((i) => [i.producto_id, i]));
  const upserts: { lista_id: string; producto_id: string; precio: number; precio_publico: number | null }[] = [];
  const bajas: string[] = [];
  for (const p of productos) {
    const precio = nro(f, `c_${p}`);
    const publico = nro(f, `p_${p}`);
    const antes = tenia.get(p);
    if (precio === null) {
      if (antes) bajas.push(p); // precio vacío = el producto sale de la lista
      continue;
    }
    // Solo lo que cambió, así el historial no se llena de renglones iguales
    if (!antes || Number(antes.precio) !== precio || (antes.precio_publico == null ? null : Number(antes.precio_publico)) !== publico) {
      upserts.push({ lista_id: lista, producto_id: p, precio, precio_publico: publico });
    }
  }
  if (upserts.length) {
    const { error } = await supabase.from('lista_cliente_items').upsert(upserts);
    if (error) volver(ruta, { error: err(error) });
  }
  if (bajas.length) {
    const { error } = await supabase.from('lista_cliente_items').delete().eq('lista_id', lista).in('producto_id', bajas);
    if (error) volver(ruta, { error: err(error) });
  }
  const { error } = await supabase
    .from('listas_cliente')
    .update({ nombre: txt(f, 'nombre') ?? undefined, notas: txt(f, 'notas'), activa: bool(f, 'activa') })
    .eq('id', lista);
  if (error) volver(ruta, { error: error.message.includes('listas_cliente_nombre') ? 'Ya hay otra lista con ese nombre' : err(error) });
  const n = upserts.length + bajas.length;
  volver(ruta, { ok: n ? `Lista guardada: ${n} precio${n === 1 ? '' : 's'} cambiado${n === 1 ? '' : 's'}` : 'Lista guardada (sin cambios de precios)' });
}

export async function aumentarListaCliente(f: FormData) {
  const { supabase } = await sesion();
  const lista = txt(f, 'lista_id')!;
  const { error } = await supabase.rpc('aumentar_lista_cliente', { p_lista: lista, p_pct: nro(f, 'pct'), p_redondeo: nro(f, 'redondeo') ?? 10 });
  volver(`/listas-clientes/${lista}`, { error: err(error), ok: `Aumento del ${txt(f, 'pct')}% aplicado` });
}

export async function avisarCambiosLista(f: FormData) {
  const { supabase } = await sesionInterna();
  const lista = txt(f, 'lista_id')!;
  const { data, error } = await supabase.rpc('avisar_cambios_lista', { p_lista: lista, p_mensaje: txt(f, 'mensaje') });
  volver(`/listas/${lista}`, { error: err(error), ok: `Aviso enviado (${data ?? 0} emails en cola)` });
}

export async function avisarCambiosListaCliente(f: FormData) {
  const { supabase } = await sesion();
  const lista = txt(f, 'lista_id')!;
  const { data, error } = await supabase.rpc('avisar_cambios_lista_cliente', { p_lista: lista, p_mensaje: txt(f, 'mensaje') });
  volver(`/listas-clientes/${lista}`, { error: err(error), ok: `Aviso enviado (${data ?? 0} emails en cola)` });
}

export async function asignarListaCliente(f: FormData) {
  const { supabase } = await sesion();
  const lista = txt(f, 'lista_id')!;
  const clientes = f.getAll('cliente_id').map(String).filter(Boolean);
  if (!clientes.length) volver(`/listas-clientes/${lista}`, { error: 'Tildá al menos un cliente' });
  const { data, error } = await supabase.from('clientes').update({ lista_cliente_id: lista }).in('id', clientes).select('id');
  const n = data?.length ?? 0;
  volver(`/listas-clientes/${lista}`, { error: err(error), ok: n === 1 ? 'Lista asignada al cliente' : `Lista asignada a ${n} clientes` });
}

export async function aplicarModeloLista(f: FormData) {
  const { supabase } = await sesion();
  const lista = txt(f, 'lista_id')!;
  const modelo = txt(f, 'modelo_id');
  if (!modelo) volver(`/listas-clientes/${lista}`, { error: 'Elegí un modelo' });
  const { data, error } = await supabase.rpc('aplicar_modelo_lista', { p_lista: lista, p_modelo: modelo });
  volver(`/listas-clientes/${lista}`, { error: err(error), ok: data ? `Modelo aplicado: ${data} precios actualizados` : 'Los precios ya coincidían con el modelo' });
}

export async function guardarModeloLista(f: FormData) {
  const { supabase } = await sesionInterna();
  const id = txt(f, 'id');
  const datos = {
    nombre: txt(f, 'nombre'),
    descripcion: txt(f, 'descripcion'),
    base: txt(f, 'base') === 'publico' ? 'publico' : 'mayorista',
    pct: nro(f, 'pct') ?? 0,
    redondeo: nro(f, 'redondeo') ?? 10,
    ...(id ? { activo: bool(f, 'activo') } : {}),
  };
  if (!datos.nombre) volver('/listas-clientes', { error: 'Poné un nombre para el modelo' });
  const { error } = id ? await supabase.from('modelos_lista_cliente').update(datos).eq('id', id) : await supabase.from('modelos_lista_cliente').insert(datos);
  volver('/listas-clientes', {
    error: error?.message.includes('modelos_lista_cliente_nombre') ? 'Ya hay un modelo con ese nombre' : err(error),
    ok: id ? 'Modelo actualizado' : 'Modelo creado',
  });
}

// ---------------------------------------------------------------------
// Campañas
// ---------------------------------------------------------------------
export async function crearCampana(f: FormData) {
  const { supabase } = await sesion();
  const productos = f.getAll('productos').map(String);
  // "Todos" ignora lo marcado; "Solo los que marque" exige al menos uno
  const algunos = txt(f, 'alcance') === 'algunos';
  const marcados = f.getAll('distribuidores').map(String);
  if (algunos && !marcados.length) volver('/campanas', { error: 'Marcá al menos un distribuidor, o elegí "Todos los distribuidores"' });
  const distribuidores = algunos ? marcados : [];
  const tipo = txt(f, 'tipo');
  const pct = nro(f, 'descuento_pct');
  const compra = nro(f, 'compra_unidades');
  const lleva = nro(f, 'bonifica_unidades');
  if (tipo === 'porcentaje' && !(pct != null && pct > 0 && pct <= 100)) volver('/campanas', { error: 'Indicá el % de descuento (entre 0,5 y 100).' });
  if (tipo === 'bonificacion' && !(compra && compra > 0 && lleva && lleva > 0)) volver('/campanas', { error: 'Para una bonificación indicá N (unidades que paga) y M (sin cargo).' });
  if (txt(f, 'desde') && txt(f, 'hasta') && txt(f, 'hasta')! < txt(f, 'desde')!) volver('/campanas', { error: 'La fecha "Hasta" no puede ser anterior a "Desde".' });
  const { data, error } = await supabase
    .from('campanas')
    .insert({
      nombre: txt(f, 'nombre'),
      descripcion: txt(f, 'descripcion'),
      tipo,
      descuento_pct: tipo === 'porcentaje' ? nro(f, 'descuento_pct') : null,
      compra_unidades: tipo === 'bonificacion' ? nro(f, 'compra_unidades') : null,
      bonifica_unidades: tipo === 'bonificacion' ? nro(f, 'bonifica_unidades') : null,
      minimo_unidades: nro(f, 'minimo_unidades') ?? 0,
      desde: txt(f, 'desde'),
      hasta: txt(f, 'hasta'),
      todos_productos: productos.length === 0,
      todos_distribuidores: distribuidores.length === 0,
      audiencia: txt(f, 'audiencia') === 'clientes_red' ? 'clientes_red' : 'distribuidores',
    })
    .select('id')
    .single();
  if (error) volver('/campanas', { error: err(error) });
  if (productos.length) await supabase.from('campana_productos').insert(productos.map((p) => ({ campana_id: data!.id, producto_id: p })));
  if (distribuidores.length) await supabase.from('campana_distribuidores').insert(distribuidores.map((d) => ({ campana_id: data!.id, distribuidor_id: d })));
  volver('/campanas', {
    ok: txt(f, 'audiencia') === 'clientes_red'
      ? 'Promoción creada. La ven los clientes de la red en su portal.'
      : 'Campaña creada. Se aplica sola en los pedidos que cumplan las condiciones.',
  });
}

export async function activarCampana(f: FormData) {
  const { supabase } = await sesion();
  const { error } = await supabase.from('campanas').update({ activa: bool(f, 'activa') }).eq('id', txt(f, 'id')!);
  volver('/campanas', { error: err(error), ok: 'Campaña actualizada' });
}

// ---------------------------------------------------------------------
// Pedidos
// ---------------------------------------------------------------------
export async function crearPedido(f: FormData) {
  const { supabase } = await sesion();
  const { data, error } = await supabase.rpc('crear_pedido', {
    p_distribuidor: txt(f, 'distribuidor_id'),
    p_modalidad: txt(f, 'modalidad') ?? 'firme',
    p_fecha: txt(f, 'fecha'),
    p_observaciones: txt(f, 'observaciones'),
    p_items: items(f),
  });
  if (error) volver('/pedidos?nuevo=1', { error: err(error) });
  volver(`/pedidos/${data}`, { ok: 'Pedido creado' });
}

// Pedido a la bodega con control de stock (0041): lo que no hay va a un pedido "sin stock" vinculado
export async function enviarPedido(f: FormData) {
  const { supabase } = await sesion();
  const dep = txt(f, 'deposito_id');
  // La tienda del distribuidor manda `volver` (su «Revisá y confirmá»); el panel de Pedidos, no.
  const vuelta = volverA(f, `/pedidos?nuevo=1${dep ? `&dep=${dep}` : ''}`);
  const lista = items(f);
  if (!lista.length) volver(vuelta, { error: 'Agregá al menos un producto' });
  const { data, error } = await supabase.rpc('enviar_pedido', {
    p: {
      distribuidor_id: txt(f, 'distribuidor_id'),
      modalidad: txt(f, 'modalidad') ?? 'firme',
      fecha: txt(f, 'fecha'),
      observaciones: txt(f, 'observaciones'),
      deposito_id: dep,
      entrega: txt(f, 'entrega') ?? 'envio',
      fecha_retiro: txt(f, 'fecha_retiro'),
      fecha_necesidad: txt(f, 'fecha_necesidad'),
      items: lista,
    },
  });
  if (error) volver(vuelta, { error: err(error) });
  const r = data as { con_stock: string | null; sin_stock: string | null; con_numero: number | null; sin_numero: number | null };
  const ok =
    r.con_stock && r.sin_stock
      ? `Se armaron dos pedidos: #${r.con_numero} con lo que hay en stock y #${r.sin_numero} sin stock, que la bodega te va a responder.`
      : r.sin_stock
        ? `Pedido sin stock #${r.sin_numero} enviado: la bodega te responde si puede tenerlo para esa fecha.`
        : `Pedido #${r.con_numero} enviado`;
  volver(`/pedidos/${r.con_stock ?? r.sin_stock}`, { ok });
}

export async function responderSinStock(f: FormData) {
  const { supabase } = await sesion();
  const id = txt(f, 'id')!;
  const resp = txt(f, 'respuesta');
  const { error } = await supabase.rpc('responder_pedido_sin_stock', {
    p_pedido: id, p_respuesta: resp, p_fecha: txt(f, 'fecha'), p_nota: txt(f, 'nota'),
  });
  volver(`/pedidos/${id}`, {
    error: err(error),
    ok: resp === 'acepta' ? 'Pedido aceptado: quedó confirmado y reserva el stock' : resp === 'propone' ? 'Fecha propuesta: el distribuidor la tiene que aceptar' : 'Pedido rechazado',
  });
}

export async function responderPropuesta(f: FormData) {
  const { supabase } = await sesion();
  const id = txt(f, 'id')!;
  const acepta = txt(f, 'acepta') === 'si';
  const { error } = await supabase.rpc('responder_propuesta_stock', { p_pedido: id, p_acepta: acepta, p_nota: txt(f, 'nota') });
  volver(`/pedidos/${id}`, { error: err(error), ok: acepta ? 'Aceptaste la fecha: el pedido quedó confirmado' : 'Desististe del pedido' });
}

export async function entregarPedido(f: FormData) {
  const { supabase } = await sesion();
  const id = txt(f, 'id')!;
  const deposito = txt(f, 'deposito_id');
  // Con número de factura, entrega y factura en un paso; sin número queda "a facturar"
  const nroFactura = bool(f, 'facturar') ? txt(f, 'nro_factura') : null;
  if (bool(f, 'facturar') && !nroFactura) volver(`/pedidos/${id}`, { error: 'Para entregar y facturar indicá el número de factura.' });
  const { error } = deposito
    ? await supabase.rpc('entregar_pedido_desde', { p_pedido: id, p_fecha: txt(f, 'fecha'), p_nro_factura: nroFactura, p_deposito: deposito })
    : await supabase.rpc('entregar_pedido', { p_pedido: id, p_fecha: txt(f, 'fecha'), p_nro_factura: nroFactura });
  volver(`/pedidos/${id}`, {
    error: err(error),
    ok:
      (deposito ? 'Pedido entregado: se descontó del depósito y se sumó al stock del distribuidor' : 'Pedido entregado: se sumó al stock del distribuidor') +
      (nroFactura ? `. Factura ${nroFactura} cargada en su cuenta corriente.` : ''),
  });
}

export async function facturarPedido(f: FormData) {
  const { supabase } = await sesionInterna();
  const id = txt(f, 'id')!;
  const { error } = await supabase.rpc('facturar_pedido', {
    p_pedido: id,
    p_fecha: txt(f, 'fecha'),
    p_numero: txt(f, 'numero'),
    p_vencimiento: txt(f, 'vencimiento'),
  });
  volver(volverA(f, `/pedidos/${id}`), { error: err(error), ok: `Factura ${txt(f, 'numero')} cargada en la cuenta corriente` });
}

export async function facturarConsignacion(f: FormData) {
  const { supabase } = await sesionInterna();
  const { error } = await supabase.rpc('facturar_consignacion', {
    p_dist: txt(f, 'distribuidor_id'),
    p_hasta: txt(f, 'hasta'),
    p_fecha: txt(f, 'fecha'),
    p_numero: txt(f, 'numero'),
    p_vencimiento: txt(f, 'vencimiento'),
  });
  volver(volverA(f, '/cuenta-corriente/a-facturar'), { error: err(error), ok: `Factura ${txt(f, 'numero')} cargada en la cuenta corriente` });
}

export async function cambiarEstadoPedido(f: FormData) {
  const { supabase } = await sesion();
  const id = txt(f, 'id')!;
  const { error } = await supabase.from('pedidos').update({ estado: txt(f, 'estado') }).eq('id', id);
  volver(`/pedidos/${id}`, { error: err(error), ok: 'Estado actualizado' });
}

export async function quitarItemPedido(f: FormData) {
  const { supabase } = await sesion();
  const { error } = await supabase.from('pedido_items').delete().eq('id', txt(f, 'item_id')!);
  volver(`/pedidos/${txt(f, 'id')}`, { error: err(error), ok: 'Renglón quitado' });
}

// ---------------------------------------------------------------------
// Ventas del distribuidor (sell-out)
// ---------------------------------------------------------------------
export async function registrarVenta(f: FormData) {
  const { supabase } = await sesion();
  const { error } = await supabase.rpc('registrar_venta', {
    p_distribuidor: txt(f, 'distribuidor_id'),
    p_cliente: txt(f, 'cliente_id'),
    p_fecha: txt(f, 'fecha'),
    p_comprobante: txt(f, 'comprobante'),
    p_notas: txt(f, 'notas'),
    p_items: items(f),
  });
  if (error) volver('/ventas/nueva', { error: err(error) });
  volver('/ventas', { ok: 'Venta registrada: se descontó del stock' });
}

export async function anularVenta(f: FormData) {
  const { supabase } = await sesion();
  const { error } = await supabase.rpc('anular_venta', { p_venta: txt(f, 'id') });
  volver('/ventas', { error: err(error), ok: 'Venta anulada: se repuso el stock' });
}

// ---------------------------------------------------------------------
// Cuenta corriente
// ---------------------------------------------------------------------
export async function registrarPago(f: FormData) {
  const { supabase, interno } = await sesion();
  const d = txt(f, 'distribuidor_id');
  const { error } = await supabase.from('pagos').insert({
    distribuidor_id: d,
    fecha: txt(f, 'fecha') ?? undefined,
    importe: nro(f, 'importe'),
    medio: txt(f, 'medio') ?? 'transferencia',
    numero: txt(f, 'numero'),
    banco: txt(f, 'banco'),
    fecha_acreditacion: txt(f, 'fecha_acreditacion'),
    notas: txt(f, 'notas'),
    comprobante_archivo: txt(f, 'comprobante_archivo'),
    estado: interno ? 'confirmado' : 'informado',
  });
  volver(`/cuenta-corriente${interno && d ? `?d=${d}` : ''}`, {
    error: err(error),
    ok: interno ? 'Pago registrado' : 'Pago informado. Se acreditará cuando lo confirmemos.',
  });
}

export async function revisarPago(f: FormData) {
  const { supabase } = await sesion();
  const { error } = await supabase.from('pagos').update({ estado: txt(f, 'estado') }).eq('id', txt(f, 'id')!);
  volver('/cuenta-corriente', { error: err(error), ok: txt(f, 'estado') === 'confirmado' ? 'Pago confirmado y acreditado' : 'Pago rechazado' });
}

export async function ajusteCuenta(f: FormData) {
  const { supabase } = await sesion();
  const d = txt(f, 'distribuidor_id')!;
  const signo = txt(f, 'signo') === 'credito' ? -1 : 1;
  const { error } = await supabase.from('cc_movimientos').insert({
    distribuidor_id: d,
    tipo: 'ajuste',
    importe: signo * Math.abs(nro(f, 'importe') ?? 0),
    vencimiento: txt(f, 'vencimiento'),
    descripcion: txt(f, 'descripcion'),
    comprobante: txt(f, 'comprobante'),
  });
  volver(`/cuenta-corriente?d=${d}`, { error: err(error), ok: 'Ajuste registrado' });
}

export async function registrarComprobante(f: FormData) {
  const { supabase } = await sesion();
  const d = txt(f, 'distribuidor_id')!;
  const tipo = txt(f, 'tipo') === 'nota_credito' ? 'nota_credito' : 'factura';
  const { error } = await supabase.rpc('registrar_comprobante', {
    p_dist: d,
    p_tipo: tipo,
    p_fecha: txt(f, 'fecha'),
    p_numero: txt(f, 'numero'),
    p_importe: nro(f, 'importe'),
    p_vencimiento: txt(f, 'vencimiento'),
    p_descripcion: txt(f, 'descripcion'),
  });
  volver(`/cuenta-corriente?d=${d}`, { error: err(error), ok: tipo === 'factura' ? 'Factura registrada' : 'Nota de crédito registrada' });
}

// ---------------------------------------------------------------------
// Stock: ajustes, conteos y devoluciones
// ---------------------------------------------------------------------
export async function ajustarStock(f: FormData) {
  const { supabase } = await sesion();
  const { error } = await supabase.rpc('ajustar_stock', {
    p_dist: txt(f, 'distribuidor_id'),
    p_prod: txt(f, 'producto_id'),
    p_mod: txt(f, 'modalidad'),
    p_cantidad: nro(f, 'cantidad'),
    p_nota: txt(f, 'nota'),
  });
  volver('/stock', { error: err(error), ok: 'Ajuste de stock registrado' });
}

/** Mínimo de un producto en el stock de un distribuidor (0056). Vacío: vuelve al general del producto. */
export async function guardarStockMinimo(f: FormData) {
  const { supabase } = await sesion();
  const d = txt(f, 'distribuidor_id');
  const { error } = await supabase.rpc('guardar_stock_minimo', { p_producto: txt(f, 'producto_id'), p_minimo: nro(f, 'minimo'), p_distribuidor: d });
  volver(d ? `/stock?d=${d}` : '/stock', { error: err(error), ok: nro(f, 'minimo') == null ? 'Vuelve a usar el mínimo general' : 'Stock mínimo guardado' });
}

export async function crearConteo(f: FormData) {
  const { supabase } = await sesion();
  const filas: { producto_id: string; modalidad: string; cantidad: number }[] = [];
  for (const [k, v] of f.entries()) {
    const m = k.match(/^c_(firme|consignacion)_(.+)$/);
    if (m && String(v).trim() !== '') filas.push({ modalidad: m[1], producto_id: m[2], cantidad: Number(v) });
  }
  const { error } = await supabase.rpc('crear_conteo', { p_distribuidor: txt(f, 'distribuidor_id'), p_fecha: txt(f, 'fecha'), p_notas: txt(f, 'notas'), p_items: filas });
  volver('/conteos', { error: err(error), ok: 'Conteo enviado. Las diferencias se ajustan al aprobarlo.' });
}

export async function revisarConteo(f: FormData) {
  const { supabase } = await sesion();
  const id = txt(f, 'id')!;
  const { error } =
    txt(f, 'accion') === 'aprobar'
      ? await supabase.rpc('aprobar_conteo', { p_conteo: id })
      : await supabase.from('conteos').update({ estado: 'rechazado' }).eq('id', id);
  volver('/conteos', { error: err(error), ok: 'Conteo revisado' });
}

export async function crearDevolucion(f: FormData) {
  const { supabase } = await sesion();
  const { error } = await supabase.rpc('crear_devolucion', { p_distribuidor: txt(f, 'distribuidor_id'), p_fecha: txt(f, 'fecha'), p_motivo: txt(f, 'motivo'), p_items: items(f) });
  volver('/conteos', { error: err(error), ok: 'Devolución registrada, pendiente de aprobación' });
}

export async function revisarDevolucion(f: FormData) {
  const { supabase } = await sesion();
  const id = txt(f, 'id')!;
  const { error } =
    txt(f, 'accion') === 'aprobar'
      ? await supabase.rpc('aprobar_devolucion', { p_dev: id })
      : await supabase.from('devoluciones').update({ estado: 'rechazado' }).eq('id', id);
  volver('/conteos', { error: err(error), ok: 'Devolución revisada' });
}

// ---------------------------------------------------------------------
// Clientes y referidos
// ---------------------------------------------------------------------
export async function guardarCliente(f: FormData) {
  const { supabase } = await sesion();
  const id = txt(f, 'id');
  const datos = {
    distribuidor_id: txt(f, 'distribuidor_id'),
    razon_social: txt(f, 'razon_social'),
    nombre_fantasia: txt(f, 'nombre_fantasia'),
    cuit: txt(f, 'cuit'),
    canal: txt(f, 'canal') ?? 'otro',
    provincia: txt(f, 'provincia'),
    localidad: txt(f, 'localidad'),
    direccion: txt(f, 'direccion'),
    contacto: txt(f, 'contacto'),
    telefono: txt(f, 'telefono'),
    email: txt(f, 'email'),
    notas: txt(f, 'notas'),
    // la lista de precios solo cambia si el formulario la trae ('' = sin lista)
    ...(f.has('lista_cliente_id') ? { lista_cliente_id: txt(f, 'lista_cliente_id') } : {}),
  };
  // Al editar, el distribuidor solo viene si lo manda la bodega (reasignar: lo valida la base, ver 0019)
  const { distribuidor_id, ...cambios } = datos;
  const { error } = id
    ? await supabase.from('clientes').update({ ...cambios, activo: bool(f, 'activo'), ...(distribuidor_id ? { distribuidor_id } : {}) }).eq('id', id)
    : await supabase.from('clientes').insert({ ...cambios, distribuidor_id });
  volver(txt(f, 'volver') ?? '/clientes', { error: err(error), ok: id ? 'Cliente actualizado' : 'Cliente creado' });
}

export async function crearReferido(f: FormData) {
  const { supabase } = await sesion();
  const { error } = await supabase.from('referidos').insert({
    distribuidor_id: txt(f, 'distribuidor_id'),
    nombre: txt(f, 'nombre'),
    canal: txt(f, 'canal') ?? 'otro',
    provincia: txt(f, 'provincia'),
    localidad: txt(f, 'localidad'),
    contacto: txt(f, 'contacto'),
    telefono: txt(f, 'telefono'),
    email: txt(f, 'email'),
    notas: txt(f, 'notas'),
  });
  volver('/referidos', { error: err(error), ok: 'Referido asignado al distribuidor' });
}

export async function actualizarReferido(f: FormData) {
  const { supabase } = await sesion();
  const { error } = await supabase
    .from('referidos')
    .update({ estado: txt(f, 'estado'), notas: txt(f, 'notas'), motivo_perdida: txt(f, 'motivo_perdida') })
    .eq('id', txt(f, 'id')!);
  volver('/referidos', {
    error: err(error),
    ok: txt(f, 'estado') === 'convertido' ? 'Referido convertido: se creó el cliente automáticamente' : 'Referido actualizado',
  });
}

// ---------------------------------------------------------------------
// Competencia
// ---------------------------------------------------------------------
export async function crearProductoCompetencia(f: FormData) {
  const { supabase } = await sesion();
  let competidor = txt(f, 'competidor_id');
  const nuevo = txt(f, 'competidor_nuevo');
  if (nuevo) {
    // si ya existe con ese nombre, se reutiliza
    const { data: existe } = await supabase.from('competidores').select('id').ilike('nombre', nuevo).maybeSingle();
    if (existe) competidor = existe.id;
    else {
      const { data, error } = await supabase.from('competidores').insert({ nombre: nuevo }).select('id').single();
      if (error) volver('/competencia', { error: err(error) });
      competidor = data!.id;
    }
  }
  if (!competidor) volver('/competencia', { error: 'Elegí un competidor o escribí uno nuevo' });
  const { data: pc, error } = await supabase
    .from('productos_competencia')
    .insert({
      competidor_id: competidor,
      nombre: txt(f, 'nombre'),
      varietal: txt(f, 'varietal'),
      segmento: txt(f, 'segmento'),
      producto_ref_id: txt(f, 'producto_ref_id'),
    })
    .select('id')
    .single();
  if (error) volver('/competencia', { error: err(error) });
  // opcional: precio relevado en el mismo paso
  const precio = nro(f, 'precio');
  if (precio && pc) {
    const { error: e2 } = await supabase.from('relevamientos_precio').insert({
      producto_competencia_id: pc.id,
      distribuidor_id: txt(f, 'distribuidor_id'),
      precio,
      canal: txt(f, 'canal') ?? 'vinoteca',
      localidad: txt(f, 'localidad'),
      fuente: txt(f, 'fuente'),
    });
    if (e2) volver('/competencia', { error: err(e2) });
  }
  volver('/competencia', { ok: precio ? 'Producto y precio de la competencia cargados' : 'Producto de la competencia agregado' });
}

export async function registrarRelevamiento(f: FormData) {
  const { supabase } = await sesion();
  const { error } = await supabase.from('relevamientos_precio').insert({
    producto_competencia_id: txt(f, 'producto_competencia_id'),
    distribuidor_id: txt(f, 'distribuidor_id'),
    fecha: txt(f, 'fecha') ?? undefined,
    canal: txt(f, 'canal') ?? 'vinoteca',
    tipo_precio: txt(f, 'tipo_precio') ?? 'publico',
    precio: nro(f, 'precio'),
    localidad: txt(f, 'localidad'),
    fuente: txt(f, 'fuente'),
  });
  volver('/competencia', { error: err(error), ok: 'Precio registrado' });
}

// ---------------------------------------------------------------------
// Usuarios (solo admin)
// ---------------------------------------------------------------------
export async function crearUsuario(f: FormData) {
  const { admin } = await sesion();
  if (!admin) volver('/usuarios', { error: 'Solo un administrador puede crear usuarios' });
  const rol = txt(f, 'rol') ?? 'distribuidor';
  const distribuidor = rol === 'distribuidor' ? txt(f, 'distribuidor_id') : null;
  const cliente = rol === 'cliente' ? txt(f, 'cliente_id') : null;
  if (rol === 'distribuidor' && !distribuidor) volver('/usuarios', { error: 'Elegí a qué distribuidor pertenece el usuario' });
  if (rol === 'cliente' && !cliente) volver('/usuarios', { error: 'Elegí a qué cliente pertenece el usuario' });

  let sb;
  try {
    sb = createAdminClient();
  } catch (e) {
    volver('/usuarios', { error: (e as Error).message });
  }
  const { data, error } = await sb.auth.admin.createUser({
    email: txt(f, 'email')!,
    password: txt(f, 'password')!,
    email_confirm: true,
    user_metadata: { nombre: txt(f, 'nombre') },
  });
  if (error) volver('/usuarios', { error: error.message });
  const { error: e2 } = await sb
    .from('perfiles')
    .upsert({ id: data.user!.id, nombre: txt(f, 'nombre') ?? txt(f, 'email'), email: txt(f, 'email'), rol, distribuidor_id: distribuidor, cliente_id: cliente });
  // Si venía de una solicitud de acceso del distribuidor, queda aprobada
  const solicitud = txt(f, 'solicitud_id');
  if (!e2 && solicitud) {
    await sb.from('solicitudes_acceso').update({ estado: 'aprobada', perfil_id: data.user!.id }).eq('id', solicitud).eq('estado', 'pendiente');
  }
  // Si venía de una solicitud hecha desde el login, queda aprobada (con la sesión del admin: queda sellado quién la resolvió)
  const registro = txt(f, 'registro_id');
  if (!e2 && registro) {
    const { supabase } = await sesion();
    await supabase.from('solicitudes_registro').update({ estado: 'aprobada', perfil_id: data.user!.id }).eq('id', registro).eq('estado', 'pendiente');
  }
  volver('/usuarios', { error: err(e2), ok: `Usuario creado. Pasale su email y contraseña inicial: puede cambiarla en "Mi usuario".` });
}

export async function actualizarPerfil(f: FormData) {
  const { supabase, admin } = await sesion();
  if (!admin) volver('/usuarios', { error: 'Solo un administrador puede editar usuarios' });
  const rol = txt(f, 'rol');
  const { error } = await supabase
    .from('perfiles')
    .update({
      rol,
      distribuidor_id: rol === 'distribuidor' ? txt(f, 'distribuidor_id') : null,
      cliente_id: rol === 'cliente' ? txt(f, 'cliente_id') : null,
      activo: bool(f, 'activo'),
      jefe_enologia: rol === 'enologo' && bool(f, 'jefe_enologia'),
      nombre: txt(f, 'nombre') ?? undefined,
    })
    .eq('id', txt(f, 'id')!);
  volver('/usuarios', { error: err(error), ok: 'Usuario actualizado' });
}

// Acceso al portal de clientes: el distribuidor lo pide, el administrador lo aprueba creando el usuario
export async function solicitarAccesoCliente(f: FormData) {
  const { supabase } = await sesion();
  const { error } = await supabase.from('solicitudes_acceso').insert({ cliente_id: txt(f, 'cliente_id'), nombre: txt(f, 'nombre'), email: txt(f, 'email') });
  const e = error?.message.includes('solicitudes_acceso_pendiente') ? 'Ese cliente ya tiene una solicitud pendiente' : err(error);
  volver('/clientes', { error: e, ok: 'Solicitud enviada. Te avisamos cuando el usuario esté creado.' });
}

export async function rechazarSolicitudAcceso(f: FormData) {
  const { supabase, admin } = await sesion();
  if (!admin) volver('/usuarios', { error: 'Solo un administrador puede resolver solicitudes' });
  const { error } = await supabase.from('solicitudes_acceso').update({ estado: 'rechazada', motivo: txt(f, 'motivo') }).eq('id', txt(f, 'id')!);
  volver('/usuarios', { error: err(error), ok: 'Solicitud rechazada' });
}

export async function descartarSolicitudRegistro(f: FormData) {
  const { supabase, admin } = await sesion();
  if (!admin) volver('/usuarios', { error: 'Solo un administrador puede resolver solicitudes' });
  const { error } = await supabase.from('solicitudes_registro').update({ estado: 'descartada', motivo: txt(f, 'motivo') }).eq('id', txt(f, 'id')!);
  volver('/usuarios', { error: err(error), ok: 'Solicitud descartada' });
}

export async function cambiarClaveUsuario(f: FormData) {
  const { admin, user } = await sesion();
  if (!admin) volver('/usuarios', { error: 'Solo un administrador puede cambiar contraseñas' });
  const id = txt(f, 'id');
  const p1 = txt(f, 'password');
  if (!id) volver('/usuarios', { error: 'Elegí el usuario' });
  if (id === user.id) volver('/usuarios', { error: 'Tu propia contraseña cambiala en "Mi usuario"' });
  if (!p1 || p1.length < 8) volver('/usuarios', { error: 'La contraseña debe tener al menos 8 caracteres' });
  let sb;
  try {
    sb = createAdminClient();
  } catch (e) {
    volver('/usuarios', { error: (e as Error).message });
  }
  const { error } = await sb.auth.admin.updateUserById(id!, { password: p1! });
  volver('/usuarios', { error: err(error), ok: 'Contraseña cambiada. Pasale la nueva al usuario: la puede cambiar en "Mi usuario".' });
}

export async function cambiarPassword(f: FormData) {
  const { supabase } = await sesion();
  const ruta = volverA(f, '/cuenta');
  const p1 = txt(f, 'password');
  if (!p1 || p1.length < 8) volver(ruta, { error: 'La contraseña debe tener al menos 8 caracteres' });
  if (p1 !== txt(f, 'password2')) volver(ruta, { error: 'Las contraseñas no coinciden' });
  const { error } = await supabase.auth.updateUser({ password: p1! });
  volver(ruta, { error: err(error), ok: 'Contraseña actualizada' });
}

// ---------------------------------------------------------------------
// Costos y gastos comerciales (solo interno)
// ---------------------------------------------------------------------
export async function guardarComponentes(f: FormData) {
  const { supabase, interno } = await sesion();
  const p = txt(f, 'producto_id')!;
  if (!interno) volver('/', { error: 'Sin permiso' });
  const conceptos = f.getAll('concepto').map((x) => String(x).trim());
  const importes = f.getAll('importe').map((x) => String(x).trim());
  const filas = conceptos
    .map((c, i) => ({ producto_id: p, concepto: c, importe: Number((importes[i] || '').replace(',', '.')), orden: i }))
    .filter((r) => r.concepto && importes[r.orden] !== '' && !Number.isNaN(r.importe));
  const { error: e1 } = await supabase.from('costo_componentes').delete().eq('producto_id', p);
  if (e1) volver(`/costos?p=${p}`, { error: err(e1) });
  if (filas.length) {
    const { error } = await supabase.from('costo_componentes').insert(filas);
    if (error) volver(`/costos?p=${p}`, { error: err(error) });
  }
  const total = filas.reduce((s, r) => s + r.importe, 0);
  volver(`/costos?p=${p}`, { ok: `Costo guardado: $${nf(total)} por unidad` });
}

export async function registrarGasto(f: FormData) {
  const { supabase } = await sesion();
  const { error } = await supabase.from('gastos_comerciales').insert({
    distribuidor_id: txt(f, 'distribuidor_id'),
    fecha: txt(f, 'fecha') ?? undefined,
    categoria: txt(f, 'categoria') ?? 'otro',
    descripcion: txt(f, 'descripcion'),
    importe: nro(f, 'importe'),
  });
  volver('/costos', { error: err(error), ok: 'Gasto registrado' });
}

export async function borrarGasto(f: FormData) {
  const { supabase } = await sesion();
  const { error } = await supabase.from('gastos_comerciales').delete().eq('id', txt(f, 'id')!);
  volver('/costos', { error: err(error), ok: 'Gasto borrado' });
}

// ---------------------------------------------------------------------
// Proveedores y su cuenta corriente
// ---------------------------------------------------------------------
export async function guardarProveedor(f: FormData) {
  const { supabase } = await sesionInterna();
  const id = txt(f, 'id');
  const datos = {
    razon_social: txt(f, 'razon_social'),
    cuit: txt(f, 'cuit'),
    rubro: txt(f, 'rubro'),
    contacto: txt(f, 'contacto'),
    telefono: txt(f, 'telefono'),
    email: txt(f, 'email'),
    direccion: txt(f, 'direccion'),
    dias_pago: nro(f, 'dias_pago') ?? 30,
    notas: txt(f, 'notas'),
    activo: id ? bool(f, 'activo') : true,
  };
  if (id) {
    const { error } = await supabase.from('proveedores').update(datos).eq('id', id);
    volver(`/proveedores/${id}`, { error: err(error), ok: 'Proveedor actualizado' });
  }
  const { data, error } = await supabase.from('proveedores').insert(datos).select('id').single();
  volver(data ? `/proveedores/${data.id}` : '/proveedores', { error: err(error), ok: 'Proveedor creado (con su depósito)' });
}

export async function registrarComprobanteProveedor(f: FormData) {
  const { supabase } = await sesionInterna();
  const p = txt(f, 'proveedor_id')!;
  const tipo = txt(f, 'tipo') === 'nota_credito' ? 'nota_credito' : 'factura';
  const { error } = await supabase.rpc('registrar_comprobante_proveedor', {
    p_prov: p,
    p_tipo: tipo,
    p_fecha: txt(f, 'fecha'),
    p_numero: txt(f, 'numero'),
    p_importe: nro(f, 'importe'),
    p_vencimiento: txt(f, 'vencimiento'),
    p_descripcion: txt(f, 'descripcion'),
  });
  volver(`/proveedores/${p}`, { error: err(error), ok: tipo === 'factura' ? 'Factura registrada' : 'Nota de crédito registrada' });
}

export async function registrarPagoProveedor(f: FormData) {
  const { supabase } = await sesionInterna();
  const p = txt(f, 'proveedor_id')!;
  const { error } = await supabase.from('pagos_proveedores').insert({
    proveedor_id: p,
    fecha: txt(f, 'fecha') ?? undefined,
    importe: nro(f, 'importe'),
    medio: txt(f, 'medio') ?? 'transferencia',
    numero: txt(f, 'numero'),
    banco: txt(f, 'banco'),
    fecha_acreditacion: txt(f, 'fecha_acreditacion'),
    notas: txt(f, 'notas'),
  });
  volver(`/proveedores/${p}`, { error: err(error), ok: 'Pago registrado' });
}

export async function ajusteCuentaProveedor(f: FormData) {
  const { supabase } = await sesionInterna();
  const p = txt(f, 'proveedor_id')!;
  const signo = txt(f, 'signo') === 'credito' ? -1 : 1;
  const { error } = await supabase.from('cc_proveedores').insert({
    proveedor_id: p,
    tipo: 'ajuste',
    importe: signo * Math.abs(nro(f, 'importe') ?? 0),
    vencimiento: txt(f, 'vencimiento'),
    descripcion: txt(f, 'descripcion'),
    comprobante: txt(f, 'comprobante'),
  });
  volver(`/proveedores/${p}`, { error: err(error), ok: 'Ajuste registrado' });
}

// ---------------------------------------------------------------------
// Depósitos, insumos, recetas y producción
// ---------------------------------------------------------------------
export async function guardarDeposito(f: FormData) {
  const { supabase } = await sesionInterna();
  const id = txt(f, 'id');
  const datos = { nombre: txt(f, 'nombre'), direccion: txt(f, 'direccion') };
  if (id) {
    const { error } = await supabase.from('depositos').update({ ...datos, activo: bool(f, 'activo'), visible_red: bool(f, 'visible_red') }).eq('id', id);
    volver(`/depositos?d=${id}`, { error: err(error), ok: 'Depósito actualizado' });
  }
  const { data, error } = await supabase.from('depositos').insert({ ...datos, tipo: 'propio' }).select('id').single();
  volver(data ? `/depositos?d=${data.id}` : '/depositos', { error: err(error), ok: 'Depósito creado' });
}

export async function moverDeposito(f: FormData) {
  const { supabase } = await sesionInterna();
  const d = txt(f, 'deposito_id')!;
  const tipo = txt(f, 'tipo') === 'ajuste' ? 'ajuste' : 'ingreso';
  const { error } = await supabase.rpc('mover_deposito', {
    p_dep: d,
    p_tipo: tipo,
    p_fecha: txt(f, 'fecha'),
    p_items: items(f),
    p_nota: txt(f, 'nota'),
    p_comprobante: txt(f, 'comprobante'),
    p_proveedor: txt(f, 'proveedor_id'),
  });
  volver(`/depositos?d=${d}`, { error: err(error), ok: tipo === 'ingreso' ? 'Ingreso registrado' : 'Ajuste registrado' });
}

export async function trasladarDeposito(f: FormData) {
  const { supabase } = await sesionInterna();
  const d = txt(f, 'origen_id')!;
  const { error } = await supabase.rpc('trasladar', {
    p_origen: d,
    p_destino: txt(f, 'destino_id'),
    p_fecha: txt(f, 'fecha'),
    p_items: items(f),
    p_nota: txt(f, 'nota'),
  });
  volver(`/depositos?d=${d}`, { error: err(error), ok: 'Traslado registrado' });
}

export async function guardarInsumo(f: FormData) {
  const { supabase } = await sesionInterna();
  const id = txt(f, 'id');
  const ruta = ['bodega', 'todos'].includes(txt(f, 'ambito') ?? '') ? `/insumos?ambito=${txt(f, 'ambito')}` : '/insumos';
  const datos = {
    codigo: txt(f, 'codigo'),
    nombre: txt(f, 'nombre'),
    categoria_id: txt(f, 'categoria_id'), // el trigger completa el enum categoria (0022)
    unidad: txt(f, 'unidad') ?? 'u',
    marca: txt(f, 'marca'),
    stock_minimo: nro(f, 'stock_minimo') ?? 0,
    notas: txt(f, 'notas'),
    activo: id ? bool(f, 'activo') : true,
  };
  const r = id
    ? await supabase.from('insumos').update(datos).eq('id', id).select('id').single()
    : await supabase.from('insumos').insert(datos).select('id').single();
  if (r.error) volver(ruta, { error: err(r.error) });
  const costo = nro(f, 'costo');
  if (costo !== null && costo !== nro(f, 'costo_anterior')) {
    const { error } = await supabase
      .from('historial_costos_insumos')
      .upsert({ insumo_id: r.data!.id, vigente_desde: txt(f, 'costo_desde') ?? hoyAR(), costo });
    if (error) volver(ruta, { error: err(error) });
  }
  volver(ruta, { ok: id ? 'Insumo actualizado' : 'Insumo creado' });
}

// Categorías de insumos (0022): se agregan, renombran, ordenan y desactivan; no se borran
export async function guardarCategoriaInsumo(f: FormData) {
  const { supabase } = await sesionInterna();
  const id = txt(f, 'id');
  const nombre = txt(f, 'nombre');
  if (!nombre) volver('/insumos?tab=categorias', { error: 'Poné un nombre para la categoría' });
  const ambito = txt(f, 'ambito') === 'bodega' ? 'bodega' : 'red';
  const datos = { nombre, orden: Math.round(nro(f, 'orden') ?? 100), ambito, ...(id ? { activa: bool(f, 'activa') } : {}) };
  const { error } = id ? await supabase.from('categorias_insumo').update(datos).eq('id', id) : await supabase.from('categorias_insumo').insert(datos);
  const e = error?.message.includes('categorias_insumo_nombre') ? 'Ya hay una categoría con ese nombre' : err(error);
  volver('/insumos?tab=categorias', { error: e, ok: id ? 'Categoría actualizada' : 'Categoría agregada' });
}

export async function guardarReceta(f: FormData) {
  const { supabase } = await sesionInterna();
  const p = txt(f, 'producto_id')!;
  const { error } = await supabase.from('recetas').upsert({ producto_id: p, insumo_id: txt(f, 'insumo_id'), cantidad: nro(f, 'cantidad') });
  volver(`/insumos?tab=recetas&p=${p}`, { error: err(error), ok: 'Receta actualizada' });
}

export async function quitarReceta(f: FormData) {
  const { supabase } = await sesionInterna();
  const p = txt(f, 'producto_id')!;
  const { error } = await supabase.from('recetas').delete().eq('producto_id', p).eq('insumo_id', txt(f, 'insumo_id')!);
  volver(`/insumos?tab=recetas&p=${p}`, { error: err(error), ok: 'Insumo quitado de la receta' });
}

export async function aplicarCostoReceta(f: FormData) {
  const { supabase } = await sesionInterna();
  const p = txt(f, 'producto_id')!;
  const { data, error } = await supabase.rpc('aplicar_costo_receta', { p_prod: p });
  volver(`/insumos?tab=recetas&p=${p}`, {
    error: err(error),
    ok: `Costo del producto actualizado: ${new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(Number(data ?? 0))} por unidad`,
  });
}

export async function registrarProduccion(f: FormData) {
  const { supabase } = await sesionInterna();
  const insumos: { insumo_id: string; cantidad: number }[] = [];
  for (const [k, v] of f.entries()) {
    if (k.startsWith('ins_') && String(v).trim() !== '') insumos.push({ insumo_id: k.slice(4), cantidad: Number(String(v).replace(',', '.')) });
  }
  const extra = txt(f, 'extra_insumo');
  if (extra && nro(f, 'extra_cantidad')) insumos.push({ insumo_id: extra, cantidad: nro(f, 'extra_cantidad')! });
  const { error } = await supabase.rpc('registrar_produccion', {
    p_dep: txt(f, 'deposito_id'),
    p_producto: txt(f, 'producto_id'),
    p_cantidad: nro(f, 'cantidad'),
    p_fecha: txt(f, 'fecha'),
    p_insumos: insumos,
    p_nota: txt(f, 'nota'),
  });
  if (error) {
    const q = new URLSearchParams({ deposito: txt(f, 'deposito_id') ?? '', producto: txt(f, 'producto_id') ?? '', cantidad: txt(f, 'cantidad') ?? '' });
    volver(`/produccion?${q}`, { error: err(error) });
  }
  volver('/produccion', { ok: 'Producción registrada: se descontaron los insumos y se sumó el producto terminado' });
}

export async function anularProduccion(f: FormData) {
  const { supabase } = await sesionInterna();
  const { error } = await supabase.rpc('anular_produccion', { p_id: txt(f, 'id') });
  volver('/produccion', { error: err(error), ok: 'Producción anulada: se revirtieron los movimientos' });
}

// ---------------------------------------------------------------------
// CRM
// ---------------------------------------------------------------------

export async function guardarCuenta(f: FormData) {
  const { supabase } = await sesionInterna();
  const id = txt(f, 'id');
  const datos = {
    nombre: txt(f, 'nombre'),
    tipo: txt(f, 'tipo') ?? 'cliente_directo',
    canal: txt(f, 'canal'),
    cuit: txt(f, 'cuit'),
    provincia: txt(f, 'provincia'),
    localidad: txt(f, 'localidad'),
    direccion: txt(f, 'direccion'),
    telefono: txt(f, 'telefono'),
    email: txt(f, 'email'),
    web: txt(f, 'web'),
    origen: txt(f, 'origen'),
    responsable_id: txt(f, 'responsable_id'),
    notas: txt(f, 'notas'),
  };
  if (id) {
    const { error } = await supabase.from('crm_cuentas').update({ ...datos, activo: bool(f, 'activo') }).eq('id', id);
    volver(`/crm/cuentas/${id}`, { error: err(error), ok: 'Cuenta actualizada' });
  }
  const { data, error } = await supabase.from('crm_cuentas').insert(datos).select('id').single();
  if (!error && txt(f, 'contacto_nombre')) {
    await supabase.from('crm_contactos').insert({
      cuenta_id: data!.id, nombre: txt(f, 'contacto_nombre'), cargo: txt(f, 'contacto_cargo'),
      telefono: txt(f, 'contacto_telefono'), email: txt(f, 'contacto_email'), principal: true,
    });
  }
  volver(data ? `/crm/cuentas/${data.id}` : '/crm/cuentas', { error: err(error), ok: 'Cuenta creada' });
}

export async function cuentaDesde(f: FormData) {
  const { supabase } = await sesionInterna();
  const { data, error } = await supabase.rpc('crm_cuenta_desde', { p_cliente: txt(f, 'cliente_id'), p_distribuidor: txt(f, 'distribuidor_id') });
  volver(data ? `/crm/cuentas/${data}` : '/crm/cuentas', { error: err(error), ok: 'Cuenta lista en el CRM' });
}

export async function guardarContacto(f: FormData) {
  const { supabase } = await sesionInterna();
  const id = txt(f, 'id');
  const cuenta = txt(f, 'cuenta_id')!;
  const datos = {
    nombre: txt(f, 'nombre'),
    cargo: txt(f, 'cargo'),
    telefono: txt(f, 'telefono'),
    email: txt(f, 'email'),
    notas: txt(f, 'notas'),
    principal: bool(f, 'principal'),
  };
  const { error } = id
    ? await supabase.from('crm_contactos').update({ ...datos, activo: bool(f, 'activo') }).eq('id', id)
    : await supabase.from('crm_contactos').insert({ ...datos, cuenta_id: cuenta });
  volver(`/crm/cuentas/${cuenta}`, { error: err(error), ok: id ? 'Contacto actualizado' : 'Contacto agregado' });
}

export async function guardarOportunidad(f: FormData) {
  const { supabase } = await sesionInterna();
  const id = txt(f, 'id');
  const datos = {
    cuenta_id: txt(f, 'cuenta_id'),
    titulo: txt(f, 'titulo'),
    contacto_id: txt(f, 'contacto_id'),
    responsable_id: txt(f, 'responsable_id'),
    monto_estimado: nro(f, 'monto_estimado'),
    unidades_estimadas: nro(f, 'unidades_estimadas'),
    fecha_cierre_estimada: txt(f, 'fecha_cierre_estimada'),
    probabilidad: nro(f, 'probabilidad'),
    notas: txt(f, 'notas'),
  };
  if (id) {
    const { error } = await supabase.from('crm_oportunidades').update(datos).eq('id', id);
    volver(`/crm/oportunidades/${id}`, { error: err(error), ok: 'Oportunidad actualizada' });
  }
  let etapa = txt(f, 'etapa_id');
  if (!etapa) {
    const { data: e } = await supabase.from('crm_etapas').select('id').eq('tipo', 'abierta').eq('activa', true).order('orden').limit(1).single();
    etapa = e?.id ?? null;
  }
  const { data, error } = await supabase.from('crm_oportunidades').insert({ ...datos, etapa_id: etapa }).select('id').single();
  volver(data ? `/crm/oportunidades/${data.id}` : volverA(f, '/crm'), { error: err(error), ok: 'Oportunidad creada' });
}

export async function moverOportunidad(f: FormData) {
  const { supabase } = await sesionInterna();
  const id = txt(f, 'id')!;
  const { error } = await supabase
    .from('crm_oportunidades')
    .update({ etapa_id: txt(f, 'etapa_id'), motivo_perdida: txt(f, 'motivo_perdida') })
    .eq('id', id);
  volver(volverA(f, `/crm/oportunidades/${id}`), { error: err(error), ok: 'Etapa actualizada' });
}

export async function registrarActividadCrm(f: FormData) {
  const { supabase } = await sesionInterna();
  const { error } = await supabase.from('crm_actividades').insert({
    cuenta_id: txt(f, 'cuenta_id'),
    oportunidad_id: txt(f, 'oportunidad_id'),
    contacto_id: txt(f, 'contacto_id'),
    tipo: txt(f, 'tipo') ?? 'llamada',
    fecha: txt(f, 'fecha') ?? undefined,
    descripcion: txt(f, 'descripcion'),
    pendiente: txt(f, 'pendiente') === 'si',
    responsable_id: txt(f, 'responsable_id'),
  });
  volver(volverA(f, '/crm'), { error: err(error), ok: txt(f, 'pendiente') === 'si' ? 'Tarea agendada' : 'Actividad registrada' });
}

export async function completarActividad(f: FormData) {
  const { supabase } = await sesionInterna();
  const { error } = await supabase.from('crm_actividades').update({ pendiente: false }).eq('id', txt(f, 'id')!);
  volver(volverA(f, '/crm'), { error: err(error), ok: 'Tarea completada' });
}

export async function guardarEtapa(f: FormData) {
  const { supabase } = await sesionInterna();
  const id = txt(f, 'id');
  const datos = {
    nombre: txt(f, 'nombre'),
    orden: nro(f, 'orden') ?? 0,
    tipo: txt(f, 'tipo') ?? 'abierta',
    probabilidad: nro(f, 'probabilidad') ?? 0,
    activa: id ? bool(f, 'activa') : true,
  };
  const { error } = id ? await supabase.from('crm_etapas').update(datos).eq('id', id) : await supabase.from('crm_etapas').insert(datos);
  volver('/crm/etapas', { error: err(error), ok: 'Etapa guardada' });
}

// ---------------------------------------------------------------------
// Pendientes de pago, pagos emitidos y cheques
// ---------------------------------------------------------------------
export async function crearPendientes(f: FormData) {
  const { supabase } = await sesionInterna();
  const frecuencia = txt(f, 'frecuencia') ?? 'unica';
  const { error } = await supabase.rpc('crear_pendientes', {
    p_concepto: txt(f, 'concepto'),
    p_categoria: txt(f, 'categoria') ?? 'otro',
    p_beneficiario: txt(f, 'beneficiario'),
    p_importe: nro(f, 'importe'),
    p_vencimiento: txt(f, 'vencimiento'),
    p_frecuencia: frecuencia,
    p_cantidad: nro(f, 'cantidad') ?? 1,
    p_notas: txt(f, 'notas'),
  });
  volver(volverA(f, '/pagos'), { error: err(error), ok: frecuencia === 'unica' ? 'Pendiente cargado' : 'Vencimientos cargados' });
}

export async function editarPendiente(f: FormData) {
  const { supabase } = await sesionInterna();
  const { error } = await supabase
    .from('pendientes_pago')
    .update({
      concepto: txt(f, 'concepto'),
      categoria: txt(f, 'categoria') ?? 'otro',
      beneficiario: txt(f, 'beneficiario'),
      importe: nro(f, 'importe'),
      vencimiento: txt(f, 'vencimiento'),
      notas: txt(f, 'notas'),
    })
    .eq('id', txt(f, 'id')!);
  volver(volverA(f, '/pagos'), { error: err(error), ok: 'Pendiente actualizado' });
}

export async function anularPendiente(f: FormData) {
  const { supabase } = await sesionInterna();
  const anular = txt(f, 'anular') !== 'no';
  let q = supabase.from('pendientes_pago').update({ anulado: anular });
  // "y los siguientes": anula también las cuotas posteriores de la misma serie
  if (txt(f, 'serie') && anular) q = q.eq('serie_id', txt(f, 'serie')!).gte('vencimiento', txt(f, 'desde')!);
  else q = q.eq('id', txt(f, 'id')!);
  const { error } = await q;
  volver(volverA(f, '/pagos'), { error: err(error), ok: anular ? 'Anulado' : 'Reactivado' });
}

export async function registrarPagoEmitido(f: FormData) {
  const { supabase } = await sesionInterna();
  const cheques = f.getAll('cheque').map(String).filter(Boolean);
  const { data, error } = await supabase.rpc('registrar_pago_emitido', {
    p_fecha: txt(f, 'fecha'),
    p_medio: cheques.length ? 'cheque' : txt(f, 'medio') ?? 'transferencia',
    p_importe: nro(f, 'importe'),
    p_numero: txt(f, 'numero'),
    p_banco: txt(f, 'banco'),
    p_vencimiento: txt(f, 'fecha_acreditacion'),
    p_proveedor: txt(f, 'proveedor_id'),
    p_beneficiario: txt(f, 'beneficiario'),
    p_notas: txt(f, 'notas'),
    p_cheques: cheques.length ? cheques : null,
  });
  if (error) volver(volverA(f, '/pagos/nuevo'), { error: err(error) });
  const destino = txt(f, 'destino_pendiente') ? `?pendiente=${txt(f, 'destino_pendiente')}` : txt(f, 'destino_factura') ? `?factura=${txt(f, 'destino_factura')}` : '';
  volver(`/pagos/${data}${destino}`, { ok: 'Pago registrado. Ahora indicá a qué se aplica.' });
}

export async function aplicarPago(f: FormData) {
  const { supabase } = await sesionInterna();
  const pago = txt(f, 'pago_id')!;
  const lista: Record<string, unknown>[] = [];
  for (const [k, v] of f.entries()) {
    const imp = Number(String(v).replace(',', '.'));
    if (!String(v).trim() || !(imp > 0)) continue;
    if (k.startsWith('fac_')) lista.push({ factura_id: k.slice(4), importe: imp });
    if (k.startsWith('pen_')) lista.push({ pendiente_id: k.slice(4), importe: imp });
  }
  if ((nro(f, 'cuenta_importe') ?? 0) > 0 && txt(f, 'cuenta_proveedor'))
    lista.push({ proveedor_id: txt(f, 'cuenta_proveedor'), importe: nro(f, 'cuenta_importe') });
  if ((nro(f, 'gasto_importe') ?? 0) > 0)
    lista.push({ categoria_gasto: txt(f, 'gasto_categoria') ?? 'otro', descripcion: txt(f, 'gasto_descripcion'), importe: nro(f, 'gasto_importe') });
  const { error } = await supabase.rpc('aplicar_pago', { p_pago: pago, p_items: lista, p_fecha: txt(f, 'fecha') });
  volver(`/pagos/${pago}`, { error: err(error), ok: 'Pago aplicado' });
}

export async function quitarAplicacion(f: FormData) {
  const { supabase } = await sesionInterna();
  const { error } = await supabase.from('aplicaciones_pago').delete().eq('id', txt(f, 'id')!);
  volver(volverA(f, '/pagos'), { error: err(error), ok: 'Aplicación quitada' });
}

export async function cambiarEstadoCheque(f: FormData) {
  const { supabase } = await sesionInterna();
  const { error } = await supabase.rpc('cambiar_estado_cheque', {
    p_cheque: txt(f, 'id'),
    p_estado: txt(f, 'estado'),
    p_fecha: txt(f, 'fecha'),
    p_notas: txt(f, 'notas'),
  });
  volver(volverA(f, '/cheques'), { error: err(error), ok: `Cheque ${txt(f, 'estado')}` });
}

export async function cargarChequeTercero(f: FormData) {
  const { supabase } = await sesionInterna();
  const { error } = await supabase.from('cheques').insert({
    tipo: 'tercero',
    estado: 'en_cartera',
    echeq: bool(f, 'echeq'),
    numero: txt(f, 'numero'),
    banco: txt(f, 'banco'),
    librador: txt(f, 'librador'),
    importe: nro(f, 'importe'),
    fecha_emision: txt(f, 'fecha_emision'),
    fecha_pago: txt(f, 'fecha_pago'),
    notas: txt(f, 'notas'),
  });
  volver('/cheques', { error: err(error), ok: 'Cheque cargado en cartera' });
}

export async function incorporarCheques() {
  const { supabase } = await sesionInterna();
  const { data, error } = await supabase.rpc('incorporar_cheques_recibidos');
  volver('/cheques', { error: err(error), ok: data ? `Se incorporaron ${data} cheques recibidos` : 'No había cheques recibidos para incorporar' });
}

// ---------------------------------------------------------------------
// Cashflow
// ---------------------------------------------------------------------
export async function guardarCuentaFondos(f: FormData) {
  const { supabase } = await sesionInterna();
  const id = txt(f, 'id');
  const datos = { nombre: txt(f, 'nombre'), tipo: txt(f, 'tipo') ?? 'banco', activa: id ? bool(f, 'activa') : true };
  const { data, error } = id
    ? await supabase.from('cuentas_fondos').update(datos).eq('id', id).select('id').single()
    : await supabase.from('cuentas_fondos').insert(datos).select('id').single();
  if (!error && !id && nro(f, 'saldo') !== null && data) {
    const r = await supabase.from('saldos_fondos').insert({ cuenta_id: data.id, saldo: nro(f, 'saldo') });
    volver(volverA(f, '/cashflow'), { error: err(r.error), ok: 'Cuenta creada' });
  }
  volver(volverA(f, '/cashflow'), { error: err(error), ok: id ? 'Cuenta actualizada' : 'Cuenta creada' });
}

export async function registrarSaldoFondos(f: FormData) {
  const { supabase } = await sesionInterna();
  const { error } = await supabase
    .from('saldos_fondos')
    .upsert({ cuenta_id: txt(f, 'cuenta_id'), fecha: txt(f, 'fecha') ?? hoyAR(), saldo: nro(f, 'saldo'), notas: txt(f, 'notas') }, { onConflict: 'cuenta_id,fecha' });
  volver(volverA(f, '/cashflow'), { error: err(error), ok: 'Saldo actualizado' });
}

export async function guardarIngresoPrevisto(f: FormData) {
  const { supabase } = await sesionInterna();
  const { error } = await supabase.from('ingresos_previstos').insert({
    concepto: txt(f, 'concepto'),
    categoria: txt(f, 'categoria') ?? 'otro',
    importe: nro(f, 'importe'),
    fecha: txt(f, 'fecha'),
    notas: txt(f, 'notas'),
  });
  volver(volverA(f, '/cashflow'), { error: err(error), ok: 'Ingreso previsto cargado' });
}

export async function marcarIngresoPrevisto(f: FormData) {
  const { supabase } = await sesionInterna();
  const id = txt(f, 'id')!;
  const { error } = txt(f, 'accion') === 'borrar'
    ? await supabase.from('ingresos_previstos').delete().eq('id', id)
    : await supabase.from('ingresos_previstos').update({ realizado: true }).eq('id', id);
  volver(volverA(f, '/cashflow'), { error: err(error), ok: txt(f, 'accion') === 'borrar' ? 'Ingreso borrado' : 'Marcado como cobrado' });
}

// ---------------------------------------------------------------------
// Comisiones de vendedores
// ---------------------------------------------------------------------
export async function guardarPctComision(f: FormData) {
  const { supabase } = await sesionInterna();
  const { error } = await supabase
    .from('comisiones_vendedores')
    .upsert({ vendedor_id: txt(f, 'vendedor_id'), vigente_desde: txt(f, 'vigente_desde') ?? hoyAR(), pct: nro(f, 'pct') }, { onConflict: 'vendedor_id,vigente_desde' });
  volver(volverA(f, '/comisiones'), { error: err(error), ok: 'Porcentaje de comisión guardado' });
}

export async function borrarPctComision(f: FormData) {
  const { supabase } = await sesionInterna();
  const { error } = await supabase.from('comisiones_vendedores').delete().eq('vendedor_id', txt(f, 'vendedor_id')!).eq('vigente_desde', txt(f, 'vigente_desde')!);
  volver(volverA(f, '/comisiones'), { error: err(error), ok: 'Porcentaje borrado' });
}

export async function liquidarComisiones(f: FormData) {
  const { supabase } = await sesionInterna();
  const { error } = await supabase.rpc('liquidar_comisiones', {
    p_vendedor: txt(f, 'vendedor_id'),
    p_fecha: txt(f, 'fecha') ?? hoyAR(),
    p_numero: txt(f, 'numero'),
    p_vencimiento: txt(f, 'vencimiento'),
    p_notas: txt(f, 'notas'),
  });
  volver(volverA(f, '/comisiones'), { error: err(error), ok: 'Comisiones liquidadas: quedaron como factura a pagar del vendedor' });
}

export async function anularLiquidacionComisiones(f: FormData) {
  const { supabase } = await sesionInterna();
  const { error } = await supabase.rpc('anular_liquidacion_comisiones', { p_liq: txt(f, 'id') });
  volver(volverA(f, '/comisiones'), { error: err(error), ok: 'Liquidación anulada: las comisiones vuelven a quedar a liquidar' });
}

export async function asignarVendedorFactura(f: FormData) {
  const { supabase } = await sesionInterna();
  const { error } = await supabase.rpc('asignar_vendedor_factura', { p_cc: txt(f, 'cc_id'), p_vendedor: txt(f, 'vendedor_id') });
  volver(volverA(f, '/comisiones'), { error: err(error), ok: 'Vendedor de la factura actualizado' });
}

// ---------------------------------------------------------------------
// Pedidos de clientes de la red (portal de clientes, etapa 3)
// cliente envía → bodega revisa y deriva → distribuidor confirma y entrega (genera su venta)
// ---------------------------------------------------------------------
export async function crearPedidoCliente(f: FormData) {
  const { supabase } = await sesion();
  const lista = items(f).map((i: { producto_id: string; cantidad: number }) => ({ producto_id: i.producto_id, cantidad: i.cantidad }));
  if (!lista.length) volver('/cliente/pedidos/nuevo', { error: 'Agregá al menos un producto' });
  const { data, error } = await supabase.rpc('crear_pedido_cliente', {
    p_items: lista,
    p_observaciones: txt(f, 'observaciones'),
    p_fecha_deseada: txt(f, 'fecha_deseada'),
  });
  if (error) volver('/cliente/pedidos/nuevo', { error: err(error) });
  volver(`/cliente/pedidos/${data}`, { ok: 'Pedido enviado. La bodega lo revisa y se lo pasa a tu distribuidor.' });
}

/** Pedido de un cliente del portal cargado por la bodega (0061): mismas validaciones que el del portal; solo internos. */
export async function crearPedidoClienteInterno(f: FormData) {
  const { supabase } = await sesionInterna();
  const cliente = txt(f, 'cliente_id');
  const ruta = `/pedidos-clientes/nuevo${cliente ? `?cliente=${cliente}` : ''}`;
  const lista: { producto_id: string; cantidad: number }[] = [];
  for (const [k, v] of f.entries()) {
    if (k.startsWith('cant_') && Number(v) > 0) lista.push({ producto_id: k.slice(5), cantidad: Math.round(Number(v)) });
  }
  if (!cliente) volver('/pedidos-clientes/nuevo', { error: 'Elegí el cliente' });
  if (!lista.length) volver(ruta, { error: 'Agregá al menos un producto' });
  const { data, error } = await supabase.rpc('crear_pedido_cliente_interno', {
    p_cliente: cliente,
    p_items: lista,
    p_observaciones: txt(f, 'observaciones'),
    p_fecha_deseada: txt(f, 'fecha_deseada'),
  });
  if (error) volver(ruta, { error: err(error) });
  volver(`/pedidos-clientes/${data}`, { ok: 'Pedido cargado a nombre del cliente. Ya lo ve en su portal; ahora revisalo y derivalo.' });
}

export async function cancelarPedidoCliente(f: FormData) {
  const { supabase } = await sesion();
  const id = txt(f, 'id')!;
  const { error } = await supabase.rpc('cancelar_pedido_cliente', { p_pedido: id });
  volver(`/cliente/pedidos/${id}`, { error: err(error), ok: 'Pedido cancelado' });
}

export async function editarPedidoCliente(f: FormData) {
  const { supabase } = await sesion();
  const id = txt(f, 'id')!;
  // cantidades de los renglones actuales (0 = quitar) + un producto nuevo opcional
  const lista: { producto_id: string; cantidad: number }[] = [];
  for (const [k, v] of f.entries()) {
    if (k.startsWith('cant_') && Number(v) > 0) lista.push({ producto_id: k.slice(5), cantidad: Math.round(Number(v)) });
  }
  const nuevo = txt(f, 'nuevo_producto');
  const cantNuevo = nro(f, 'nuevo_cantidad');
  if (nuevo && cantNuevo && cantNuevo > 0) {
    const ya = lista.find((l) => l.producto_id === nuevo);
    if (ya) ya.cantidad += Math.round(cantNuevo);
    else lista.push({ producto_id: nuevo, cantidad: Math.round(cantNuevo) });
  }
  if (!lista.length) volver(`/pedidos-clientes/${id}`, { error: 'El pedido tiene que tener al menos un producto. Si no corresponde, rechazalo.' });
  const { error } = await supabase.rpc('editar_pedido_cliente', { p_pedido: id, p_items: lista });
  volver(`/pedidos-clientes/${id}`, { error: err(error), ok: 'Pedido actualizado' });
}

export async function derivarPedidoCliente(f: FormData) {
  const { supabase } = await sesion();
  const id = txt(f, 'id')!;
  const { error } = await supabase.rpc('derivar_pedido_cliente', { p_pedido: id, p_nota: txt(f, 'nota'), p_distribuidor: txt(f, 'distribuidor_id') === 'directo' ? null : txt(f, 'distribuidor_id'), p_directo: txt(f, 'distribuidor_id') === 'directo' });
  volver(`/pedidos-clientes/${id}`, { error: err(error), ok: 'Pedido derivado al distribuidor' });
}

export async function rechazarPedidoCliente(f: FormData) {
  const { supabase } = await sesion();
  const id = txt(f, 'id')!;
  const { error } = await supabase.rpc('rechazar_pedido_cliente', { p_pedido: id, p_motivo: txt(f, 'motivo') });
  volver(`/pedidos-clientes/${id}`, { error: err(error), ok: 'Pedido rechazado' });
}

export async function confirmarPedidoCliente(f: FormData) {
  const { supabase } = await sesion();
  const id = txt(f, 'id')!;
  const precios: { item_id: string; precio?: number | null; cantidad?: number }[] = [];
  const renglon = (item: string) => { let r = precios.find((x) => x.item_id === item); if (!r) { r = { item_id: item }; precios.push(r); } return r; };
  for (const [k, v] of f.entries()) {
    if (k.startsWith('cant_')) {
      const s = String(v).trim();
      if (s !== '') renglon(k.slice(5)).cantidad = Number(s);
    }
    if (k.startsWith('precio_')) {
      const s = String(v).trim().replace(',', '.');
      renglon(k.slice(7)).precio = s === '' ? null : Number(s);
    }
  }
  const { error } = await supabase.rpc('confirmar_pedido_cliente', { p_pedido: id, p_precios: precios });
  volver(`/pedidos-clientes/${id}`, { error: err(error), ok: 'Pedido confirmado. Si quedó una parte sin aceptar, volvió a la bodega en un pedido aparte.' });
}

export async function entregarPedidoCliente(f: FormData) {
  const { supabase } = await sesion();
  const id = txt(f, 'id')!;
  const { error } = await supabase.rpc('entregar_pedido_cliente', { p_pedido: id, p_fecha: txt(f, 'fecha') ?? hoyAR(), p_comprobante: txt(f, 'comprobante'), p_deposito: txt(f, 'deposito') });
  volver(`/pedidos-clientes/${id}`, { error: err(error), ok: txt(f, 'deposito') ? 'Pedido entregado: se descontó del depósito de la bodega.' : 'Pedido entregado: la venta al cliente quedó registrada y se descontó tu stock.' });
}

// ---------------------------------------------------------------------
// Apoyo comercial y material descargable (portal de clientes, etapa 4)
// ---------------------------------------------------------------------
export async function crearSolicitudApoyo(f: FormData) {
  const { supabase, esCliente } = await sesion();
  const ruta = esCliente ? '/cliente/apoyo' : '/apoyo';
  // quién la pide y para qué distribuidor/cliente lo completa la base según el usuario
  const { data, error } = await supabase
    .from('solicitudes_apoyo')
    .insert({
      tipo: txt(f, 'tipo') ?? 'otro',
      descripcion: txt(f, 'descripcion'),
      fecha_deseada: txt(f, 'fecha_deseada'),
      cliente_id: esCliente ? null : txt(f, 'cliente_id'),
      distribuidor_id: txt(f, 'distribuidor_id'),
    })
    .select('id')
    .single();
  if (error) volver(ruta, { error: err(error) });
  volver(`${ruta}/${data!.id}`, { ok: 'Solicitud enviada. La bodega la va a atender y te responde por acá.' });
}

export async function actualizarSolicitudApoyo(f: FormData) {
  const { supabase } = await sesionInterna();
  const id = txt(f, 'id')!;
  const { error } = await supabase
    .from('solicitudes_apoyo')
    .update({ estado: txt(f, 'estado'), responsable_id: txt(f, 'responsable_id'), respuesta: txt(f, 'respuesta') })
    .eq('id', id);
  if (error) volver(`/apoyo/${id}`, { error: err(error) });
  const { error: e2 } = await supabase.from('solicitudes_apoyo_notas').upsert({ solicitud_id: id, notas: txt(f, 'notas'), updated_at: new Date().toISOString() });
  volver(`/apoyo/${id}`, { error: err(e2), ok: 'Solicitud actualizada' });
}

export async function registrarGastoApoyo(f: FormData) {
  const { supabase } = await sesionInterna();
  const id = txt(f, 'id')!;
  const { error } = await supabase.rpc('registrar_gasto_apoyo', {
    p_solicitud: id,
    p_importe: nro(f, 'importe'),
    p_fecha: txt(f, 'fecha') ?? hoyAR(),
    p_descripcion: txt(f, 'descripcion'),
  });
  volver(`/apoyo/${id}`, { error: err(error), ok: 'Gasto comercial registrado: ya suma en el ROI del distribuidor' });
}

export async function crearRecurso(f: FormData) {
  const { supabase } = await sesionInterna();
  const archivo = txt(f, 'archivo');
  const url = txt(f, 'url');
  if (!archivo && !url) volver('/material', { error: 'Subí un archivo (esperá a que diga "Listo") o poné un link' });
  const { error } = await supabase.from('recursos').insert({
    titulo: txt(f, 'titulo'),
    descripcion: txt(f, 'descripcion'),
    tipo: txt(f, 'tipo') ?? 'otro',
    producto_id: txt(f, 'producto_id'),
    archivo,
    nombre_archivo: archivo ? txt(f, 'nombre_archivo') : null,
    tamano: archivo ? nro(f, 'tamano') : null,
    url: archivo ? null : url,
    visible_para: txt(f, 'visible_para') === 'distribuidores' ? 'distribuidores' : 'todos',
  });
  if (error && archivo) await supabase.storage.from('recursos').remove([archivo]);
  volver('/material', { error: err(error), ok: 'Material publicado' });
}

export async function activarRecurso(f: FormData) {
  const { supabase } = await sesionInterna();
  const { error } = await supabase.from('recursos').update({ activo: bool(f, 'activo') }).eq('id', txt(f, 'id')!);
  volver('/material', { error: err(error), ok: bool(f, 'activo') ? 'Material visible otra vez' : 'Material oculto del portal' });
}

export async function borrarRecurso(f: FormData) {
  const { supabase } = await sesionInterna();
  const id = txt(f, 'id')!;
  const { data: r } = await supabase.from('recursos').select('archivo').eq('id', id).single();
  const { error } = await supabase.from('recursos').delete().eq('id', id);
  if (!error && r?.archivo) await supabase.storage.from('recursos').remove([r.archivo]);
  volver('/material', { error: err(error), ok: 'Material borrado' });
}

// ---------------------------------------------------------------------
// Avisos por email (configuración solo admin; cada usuario elige si los recibe)
// ---------------------------------------------------------------------
export async function guardarConfigAvisos(f: FormData) {
  const { supabase, admin } = await sesion();
  if (!admin) volver('/', { error: 'Sin permiso' });
  const { error } = await supabase.rpc('configurar_avisos', {
    p_activo: bool(f, 'activo'),
    p_remitente: txt(f, 'remitente') ?? '',
    p_responder_a: txt(f, 'responder_a'),
    p_url_app: txt(f, 'url_app') ?? '',
    p_api_key: txt(f, 'api_key'),
  });
  volver('/avisos', { error: err(error), ok: 'Configuración guardada' });
}

export async function probarAvisos() {
  const { supabase, admin } = await sesion();
  if (!admin) volver('/', { error: 'Sin permiso' });
  const { data, error } = await supabase.rpc('probar_avisos');
  if (!error && !data) volver('/avisos', { error: 'No se encoló: revisá que tu usuario tenga email y reciba avisos (Mi usuario)' });
  volver('/avisos', { error: err(error), ok: 'Email de prueba en camino: llega a tu casilla en menos de un minuto' });
}

export async function reintentarAvisos() {
  const { supabase, admin } = await sesion();
  if (!admin) volver('/', { error: 'Sin permiso' });
  const { data, error } = await supabase.rpc('reintentar_avisos');
  volver('/avisos', { error: err(error), ok: `${data ?? 0} avisos vuelven a la cola` });
}

export async function cambiarRecibeAvisos(f: FormData) {
  const { supabase } = await sesion();
  const ruta = volverA(f, '/cuenta');
  const recibe = bool(f, 'recibe');
  const { error } = await supabase.rpc('cambiar_recibe_avisos', { p_recibe: recibe });
  volver(ruta, { error: err(error), ok: recibe ? 'Vas a recibir los avisos por email' : 'Listo, no vas a recibir más avisos por email' });
}

// ---------- Venta directa, conceptos en la factura y envíos (0054, 0055) ----------
export async function confirmarVentaDirecta(f: FormData) {
  const { supabase } = await sesionInterna();
  const id = txt(f, 'id')!;
  const renglones: { item_id: string; cantidad: number }[] = [];
  for (const [k, v] of f.entries()) {
    if (k.startsWith('cant_') && String(v).trim() !== '') renglones.push({ item_id: k.slice(5), cantidad: Number(v) });
  }
  const { data, error } = await supabase.rpc('confirmar_venta_directa', {
    p_pedido: id,
    p: { lista_id: txt(f, 'lista_id'), deposito_id: txt(f, 'deposito_id'), pct_distribuidor: txt(f, 'pct_distribuidor'), items: renglones },
  });
  const r = data as { con_stock?: string | null; sin_stock?: string | null } | null;
  if (!error && r?.con_stock) volver(`/pedidos/${r.con_stock}`, { ok: 'Venta directa confirmada: este es el pedido de la bodega. Entregalo y facturalo desde acá.' });
  if (!error && r?.sin_stock) volver(`/pedidos/${r.sin_stock}`, { ok: 'Venta directa confirmada, sin stock en el depósito: respondé la fecha desde acá.' });
  volver(`/pedidos-clientes/${id}`, { error: err(error) ?? 'No se pudo confirmar' });
}

export async function agregarCargoPedido(f: FormData) {
  const { supabase } = await sesionInterna();
  const id = txt(f, 'id')!;
  const { error } = await supabase.rpc('agregar_cargo_pedido', {
    p_pedido: id, p_tipo: txt(f, 'tipo') ?? 'otro', p_concepto: txt(f, 'concepto'), p_importe: Number(String(f.get('importe') ?? '').replace(',', '.')),
  });
  volver(`/pedidos/${id}`, { error: err(error), ok: 'Concepto agregado: se factura con el pedido' });
}

export async function quitarCargoPedido(f: FormData) {
  const { supabase } = await sesionInterna();
  const { error } = await supabase.rpc('quitar_cargo_pedido', { p_cargo: txt(f, 'cargo_id') });
  volver(`/pedidos/${txt(f, 'id')}`, { error: err(error), ok: 'Concepto quitado' });
}

export async function guardarEnvio(f: FormData) {
  const { supabase } = await sesionInterna();
  const pedido = txt(f, 'pedido_id');
  const { error } = await supabase.rpc('guardar_envio', {
    p: {
      id: txt(f, 'envio_id'), pedido_id: pedido, transportista_id: txt(f, 'transportista_id'), deposito_id: txt(f, 'deposito_id'),
      fecha: txt(f, 'fecha'), remito: txt(f, 'remito'), seguimiento: txt(f, 'seguimiento'),
      costo_estimado: txt(f, 'costo_estimado')?.replace(',', '.') ?? null, notas: txt(f, 'notas'),
    },
  });
  volver(volverA(f, `/pedidos/${pedido}`), { error: err(error), ok: 'Envío guardado. El flete estimado queda como pendiente de pago hasta que llegue la factura.' });
}

export async function avanzarEnvio(f: FormData) {
  const { supabase } = await sesionInterna();
  const { error } = await supabase.rpc('avanzar_envio', { p_envio: txt(f, 'envio_id'), p_estado: txt(f, 'estado') });
  volver(volverA(f, '/envios'), { error: err(error), ok: 'Envío actualizado' });
}

export async function facturarEnvios(f: FormData) {
  const { supabase } = await sesionInterna();
  const envios = f.getAll('envio').map(String).filter(Boolean);
  const { error } = await supabase.rpc('facturar_envios', {
    p_transportista: txt(f, 'transportista_id'), p_envios: envios, p_fecha: txt(f, 'fecha') ?? hoyAR(), p_numero: txt(f, 'numero'),
    p_importe: Number(String(f.get('importe') ?? '').replace(',', '.')), p_vencimiento: txt(f, 'vencimiento'),
  });
  volver(`/envios?t=${txt(f, 'transportista_id') ?? ''}`, { error: err(error), ok: `Factura ${txt(f, 'numero')} cargada en la cuenta del transportista` });
}

export async function guardarConfigVentaDirecta(f: FormData) {
  const { supabase } = await sesionInterna();
  const n = (k: string) => { const v = txt(f, k); return v == null ? null : Number(v.replace(',', '.')); };
  const { error } = await supabase.from('config_venta_directa').update({
    pct_distribuidor: n('pct_distribuidor') ?? 0, flete_importe: n('flete_importe') ?? 0, flete_gratis_desde: n('flete_gratis_desde'),
    dias_pago: n('dias_pago') ?? 0, updated_at: new Date().toISOString(),
  }).eq('id', true);
  volver('/envios?config=1', { error: err(error), ok: 'Configuración de la venta directa guardada' });
}

export async function informarPagoCliente(f: FormData) {
  const { supabase } = await sesion();
  const { error } = await supabase.rpc('informar_pago_cliente', {
    p: {
      fecha: txt(f, 'fecha'), importe: txt(f, 'importe')?.replace(',', '.'), medio: txt(f, 'medio'), numero: txt(f, 'numero'),
      banco: txt(f, 'banco'), fecha_acreditacion: txt(f, 'fecha_acreditacion'), notas: txt(f, 'notas'),
    },
  });
  volver('/cliente/mi-cuenta', { error: err(error), ok: 'Pago informado: lo vemos y lo confirmamos en tu cuenta' });
}

export async function marcarTransportista(f: FormData) {
  const { supabase } = await sesionInterna();
  const { error } = await supabase.from('proveedores').update({ transportista: txt(f, 'transportista') === 'si' }).eq('id', txt(f, 'proveedor_id'));
  volver('/envios?config=1', { error: err(error), ok: txt(f, 'transportista') === 'si' ? 'Proveedor marcado como transportista' : 'Ya no figura como transportista' });
}
