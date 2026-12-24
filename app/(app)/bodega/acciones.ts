'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { sesionBodega } from '@/lib/auth';
import { leerCondiciones } from '@/lib/reglas-bodega';
import { consultarAsistente, iaConfigurada, VERSION_PROMPT } from '@/lib/ia/asistente';
import { contextoLote } from '@/lib/ia/contexto-lote';
import type { RespuestaIA } from '@/lib/ia/esquema';

// ---------------------------------------------------------------------
// Bodega (0027). Los saldos los calcula la base: acá solo se arma el pedido
// y se llama a las funciones (registrar / confirmar / anular).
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
const json = <T,>(f: FormData, k: string, def: T): T => {
  try {
    return JSON.parse(String(f.get(k) || '')) as T;
  } catch {
    return def;
  }
};

type Res = { ruta: string; ok?: string; error?: string };
// Un reenvío (carga sin conexión) de algo que ya entró: el id_cliente único lo frena.
const repetida = (e: { code?: string; message: string } | null) => !!e && e.code === '23505' && e.message.includes('id_cliente');

function volver(ruta: string, r: { ok?: string; error?: string }): never {
  const sep = ruta.includes('?') ? '&' : '?';
  revalidatePath('/bodega', 'layout');
  redirect(r.error ? `${ruta}${sep}error=${encodeURIComponent(r.error)}` : `${ruta}${sep}ok=${encodeURIComponent(r.ok ?? 'Listo')}`);
}
const volverA = (f: FormData, porDefecto: string) => {
  const v = txt(f, 'volver');
  return v && v.startsWith('/') && !v.startsWith('//') ? v : porDefecto;
};
function err(e: { message: string } | null) {
  if (!e) return undefined;
  const m = e.message;
  if (m.includes('row-level security') || m.includes('permission denied')) return 'No tenés permiso para esta operación (lo hace el enólogo).';
  if (m.includes('vasijas_codigo')) return 'Ya hay una vasija con ese código.';
  if (m.includes('establecimientos_nombre')) return 'Ya hay un establecimiento con ese nombre.';
  if (m.includes('sectores_nombre')) return 'Ese establecimiento ya tiene un sector con ese nombre.';
  if (m.includes('lote_terceros_tiene_dueno')) return 'El vino de terceros necesita el productor dueño (y el propio no lleva dueño).';
  if (m.includes('duplicate key')) return 'Ya existe un registro con ese dato.';
  if (m.includes('violates check constraint')) return 'Hay un dato fuera de rango o incompleto. Revisá el formulario.';
  return m;
}

// ---------------------------------------------------------------------
// Establecimientos, sectores y vasijas (enólogo)
// ---------------------------------------------------------------------
export async function guardarEstablecimiento(f: FormData) {
  const { supabase } = await sesionBodega();
  const id = txt(f, 'id');
  const datos = {
    nombre: txt(f, 'nombre'),
    tipo: txt(f, 'tipo') === 'tercero' ? 'tercero' : 'propio',
    inscripcion_inv: txt(f, 'inscripcion_inv'),
    domicilio: txt(f, 'domicilio'),
    localidad: txt(f, 'localidad'),
    provincia: txt(f, 'provincia'),
    notas: txt(f, 'notas'),
    activo: id ? bool(f, 'activo') : true,
  };
  const { error } = id ? await supabase.from('establecimientos').update(datos).eq('id', id) : await supabase.from('establecimientos').insert(datos);
  volver('/bodega/establecimientos', { error: err(error), ok: id ? 'Establecimiento guardado' : 'Establecimiento creado' });
}

export async function guardarSector(f: FormData) {
  const { supabase } = await sesionBodega();
  const id = txt(f, 'id');
  const datos = { nombre: txt(f, 'nombre'), orden: nro(f, 'orden') ?? 0, activo: id ? bool(f, 'activo') : true };
  const { error } = id
    ? await supabase.from('sectores').update(datos).eq('id', id)
    : await supabase.from('sectores').insert({ ...datos, establecimiento_id: txt(f, 'establecimiento_id') });
  volver('/bodega/establecimientos', { error: err(error), ok: id ? 'Sector guardado' : 'Sector creado' });
}

export async function guardarVasija(f: FormData) {
  const { supabase } = await sesionBodega();
  const id = txt(f, 'id');
  const datos = {
    codigo: txt(f, 'codigo'),
    sector_id: txt(f, 'sector_id'),
    tipo: txt(f, 'tipo') ?? 'tanque',
    material: txt(f, 'material'),
    revestimiento: txt(f, 'revestimiento'),
    capacidad_l: nro(f, 'capacidad_l'),
    control_temperatura: bool(f, 'control_temperatura'),
    estado: txt(f, 'estado') ?? 'operativa',
    limpia: id ? bool(f, 'limpia') : true,
    grupo: txt(f, 'grupo'),
    tonelero: txt(f, 'tonelero'),
    roble_origen: txt(f, 'roble_origen'),
    tostado: txt(f, 'tostado'),
    anio: nro(f, 'anio'),
    usos: nro(f, 'usos') ?? 0,
    orden: nro(f, 'orden') ?? 0,
    notas: txt(f, 'notas'),
    activo: id ? bool(f, 'activo') : true,
  };
  if (id) {
    const { error } = await supabase.from('vasijas').update(datos).eq('id', id);
    volver(`/bodega/vasijas/${id}`, { error: err(error), ok: 'Vasija guardada' });
  }
  const { data, error } = await supabase.from('vasijas').insert(datos).select('id').single();
  if (error) volver('/bodega/vasijas', { error: err(error) });
  volver(`/bodega/vasijas/${data!.id}`, { ok: 'Vasija creada' });
}

// ---------------------------------------------------------------------
// Lotes (enólogo): datos descriptivos y composición
// ---------------------------------------------------------------------
export async function guardarLote(f: FormData) {
  const { supabase } = await sesionBodega();
  const id = txt(f, 'id')!;
  const { error } = await supabase
    .from('lotes_vino')
    .update({ nombre: txt(f, 'nombre'), estado: txt(f, 'estado'), color: txt(f, 'color'), tipificacion: txt(f, 'tipificacion'), notas: txt(f, 'notas') })
    .eq('id', id);
  volver(`/bodega/lotes/${id}`, { error: err(error), ok: 'Lote guardado' });
}

type Comp = { varietal: string; anada: string; origen: string; pct: string };
export async function guardarComposicion(f: FormData) {
  const { supabase, enologo } = await sesionBodega();
  const id = txt(f, 'lote_id')!;
  if (!enologo) volver(`/bodega/lotes/${id}`, { error: 'La composición la carga el enólogo' });
  const filas = json<Comp[]>(f, 'composicion', []).filter((c) => c.varietal?.trim() && Number(c.pct) > 0);
  const suma = filas.reduce((s, c) => s + Number(c.pct), 0);
  if (filas.length && Math.abs(suma - 100) > 0.5) volver(`/bodega/lotes/${id}`, { error: `La composición suma ${suma}%: tiene que sumar 100` });
  const { error: e1 } = await supabase.from('lote_composicion').delete().eq('lote_id', id);
  if (e1) volver(`/bodega/lotes/${id}`, { error: err(e1) });
  if (filas.length) {
    const { error } = await supabase.from('lote_composicion').insert(
      filas.map((c) => ({ lote_id: id, varietal: c.varietal.trim(), anada: c.anada ? Number(c.anada) : null, origen: c.origen?.trim() || null, pct: Number(c.pct) })),
    );
    if (error) volver(`/bodega/lotes/${id}`, { error: err(error) });
  }
  volver(`/bodega/lotes/${id}`, { ok: 'Composición guardada' });
}

// ---------------------------------------------------------------------
// Movimientos de vino
// ---------------------------------------------------------------------
type Item = { lote_id?: string; lote?: 'nuevo'; vasija_id: string; litros: number };

async function movimientoCore(f: FormData): Promise<Res> {
  const { supabase, operaBodega } = await sesionBodega();
  const tipo = txt(f, 'tipo') ?? '';
  const ruta = `/bodega/movimientos/nuevo?tipo=${encodeURIComponent(tipo)}`;
  if (!operaBodega) return { ruta, error: 'Tu usuario puede ver la bodega pero no registrar movimientos' };
  const itemsMov = json<Item[]>(f, 'items', []);
  if (!itemsMov.length) return { ruta, error: 'Cargá al menos un renglón con vasija y litros' };

  const p: Record<string, unknown> = {
    tipo,
    fecha_efecto: txt(f, 'fecha_efecto'),
    id_cliente: txt(f, 'id_cliente'),
    merma_tipo: txt(f, 'merma_tipo'),
    motivo: txt(f, 'motivo'),
    notas: txt(f, 'notas'),
    permite_mezcla: bool(f, 'permite_mezcla'),
    items: itemsMov,
  };
  if (tipo === 'tratamiento') {
    p.detalle = { producto: txt(f, 'producto'), dosis: txt(f, 'dosis'), unidad: txt(f, 'unidad_dosis') };
  }
  if (itemsMov.some((i) => i.lote === 'nuevo')) {
    p.nuevo_lote = {
      nombre: txt(f, 'lote_nombre'),
      regimen: txt(f, 'regimen'),
      propietario_id: txt(f, 'regimen') === 'terceros' ? txt(f, 'propietario_id') : null,
      color: txt(f, 'color'),
      estado: txt(f, 'estado'),
      composicion: json<Comp[]>(f, 'composicion', []).filter((c) => c.varietal?.trim()),
    };
  }
  const { data, error } = await supabase.rpc('registrar_movimiento_vino', { p, p_confirmar: bool(f, 'confirmar') });
  if (error) return { ruta, error: err(error) };
  const r = data as { id: string; numero: number; estado: string; lote_id: string | null; repetido?: boolean };
  // Tratamiento con un insumo de bodega: se registra el uso (descuenta stock y suma al costo del lote)
  let extra = '';
  if (tipo === 'tratamiento' && !r.repetido && txt(f, 'insumo_id') && nro(f, 'insumo_cantidad')) {
    const { error: eu } = await supabase.rpc('registrar_uso_insumo', {
      p: { movimiento_id: r.id, insumo_id: txt(f, 'insumo_id'), cantidad: nro(f, 'insumo_cantidad') },
    });
    extra = eu ? ` · El uso del insumo no se registró: ${err(eu)}` : ' · Uso del insumo registrado';
  }
  const msg = (r.repetido
    ? `El movimiento Nº ${r.numero} ya estaba registrado`
    : r.estado === 'confirmado'
      ? `Movimiento Nº ${r.numero} registrado y confirmado`
      : `Movimiento Nº ${r.numero} registrado: queda pendiente de confirmación del enólogo`) + extra;
  return { ruta: r.lote_id ? `/bodega/lotes/${r.lote_id}` : '/bodega/movimientos', ok: msg };
}
export async function registrarMovimientoVino(f: FormData) {
  const r = await movimientoCore(f);
  volver(r.ruta, r);
}

export async function confirmarMovimientoVino(f: FormData) {
  const { supabase } = await sesionBodega();
  const { error } = await supabase.rpc('confirmar_movimiento_vino', { p_mov: txt(f, 'id') });
  volver(volverA(f, '/bodega/movimientos'), { error: err(error), ok: 'Movimiento confirmado' });
}

export async function anularMovimientoVino(f: FormData) {
  const { supabase } = await sesionBodega();
  const { error } = await supabase.rpc('anular_movimiento_vino', { p_mov: txt(f, 'id'), p_motivo: txt(f, 'motivo') ?? '' });
  volver(volverA(f, '/bodega/movimientos'), { error: err(error), ok: 'Movimiento anulado' });
}

// ---------------------------------------------------------------------
// Importación inicial (fase 0). "Revisar" corre todo en la base y lo deshace.
// ---------------------------------------------------------------------
export async function importarVasijas(f: FormData) {
  const { supabase, enologo } = await sesionBodega();
  const ruta = '/bodega/importar?p=vasijas';
  if (!enologo) volver(ruta, { error: 'La importación la hace el enólogo' });
  const filas = json<Record<string, string>[]>(f, 'filas', []);
  if (!filas.length) volver(ruta, { error: 'No hay filas para importar: pegá la planilla o subí el CSV' });
  const probar = txt(f, 'modo') !== 'importar';
  const { data, error } = await supabase.rpc('importar_vasijas', { p_filas: filas, p_probar: probar });
  if (error) volver(ruta, { error: err(error) });
  const r = data as { filas: number; establecimientos_nuevos: number; sectores_nuevos: number; vasijas_nuevas: number; vasijas_actualizadas: number };
  const resumen = `${r.filas} filas: ${r.vasijas_nuevas} vasijas nuevas, ${r.vasijas_actualizadas} actualizadas, ${r.establecimientos_nuevos} establecimientos y ${r.sectores_nuevos} sectores nuevos`;
  volver(probar ? ruta : '/bodega', { ok: probar ? `Revisado, está todo bien (no se guardó nada). ${resumen}.` : `Importado. ${resumen}.` });
}

export async function importarSaldos(f: FormData) {
  const { supabase, enologo } = await sesionBodega();
  const ruta = '/bodega/importar?p=saldos';
  if (!enologo) volver(ruta, { error: 'La importación la hace el enólogo' });
  const filas = json<Record<string, string>[]>(f, 'filas', []);
  if (!filas.length) volver(ruta, { error: 'No hay filas para importar: pegá la planilla o subí el CSV' });
  const probar = txt(f, 'modo') !== 'importar';
  const { data, error } = await supabase.rpc('importar_saldos_iniciales', { p_filas: filas, p_fecha: txt(f, 'fecha'), p_probar: probar });
  if (error) volver(ruta, { error: err(error) });
  const r = data as { filas: number; lotes: number; litros: number };
  const resumen = `${r.filas} filas: ${r.lotes} lotes, ${Number(r.litros).toLocaleString('es-AR')} L`;
  volver(probar ? ruta : '/bodega', { ok: probar ? `Revisado, está todo bien (no se guardó nada). ${resumen}.` : `Importado. ${resumen}.` });
}

// ---------------------------------------------------------------------
// Vendimia (0029): pesadas, encubado, acuerdos y controles de fermentación
// ---------------------------------------------------------------------
const errVendimia = (e: { message: string } | null) => {
  if (!e) return undefined;
  if (e.message.includes('recepcion_productor')) return 'La uva comprada o de terceros necesita el productor (y la propia no lleva).';
  if (e.message.includes('recepcion_neto_positivo')) return 'La tara tiene que ser menor que el peso bruto.';
  if (e.message.includes('control_con_dato')) return 'Cargá al menos un dato: densidad, temperatura, °Brix, una labor o una nota.';
  return err(e);
};

/** Densidad: acepta 1,090 o 1090 (g/L) y la guarda como 1.090. */
const densidad = (f: FormData, k: string) => {
  const n = nro(f, k);
  if (n === null || Number.isNaN(n)) return null;
  return n > 10 ? n / 1000 : n;
};

async function recepcionCore(f: FormData): Promise<Res> {
  const { supabase, operaBodega } = await sesionBodega();
  const ruta = '/bodega/vendimia/recepciones';
  if (!operaBodega) return { ruta, error: 'Tu usuario puede ver la bodega pero no cargar pesadas' };
  const regimen = txt(f, 'regimen') ?? 'propio';
  const datos = {
    fecha: txt(f, 'fecha'),
    hora: txt(f, 'hora'),
    regimen,
    proveedor_id: regimen === 'propio' ? null : txt(f, 'proveedor_id'),
    acuerdo_id: regimen === 'propio' ? null : txt(f, 'acuerdo_id'),
    varietal: txt(f, 'varietal'),
    origen: txt(f, 'origen'),
    comprobante: txt(f, 'comprobante'),
    transporte: txt(f, 'transporte'),
    bruto_kg: nro(f, 'bruto_kg'),
    tara_kg: nro(f, 'tara_kg') ?? 0,
    brix: nro(f, 'brix'),
    acidez: nro(f, 'acidez'),
    ph: nro(f, 'ph'),
    sanidad: txt(f, 'sanidad'),
    temperatura: nro(f, 'temperatura'),
    observaciones: txt(f, 'observaciones'),
    ...(txt(f, 'id_cliente') ? { id_cliente: txt(f, 'id_cliente') } : {}),
  };
  const { error } = await supabase.from('recepciones_uva').insert(datos);
  if (repetida(error)) return { ruta, ok: 'La pesada ya estaba registrada' };
  return { ruta, error: errVendimia(error), ok: 'Pesada registrada' };
}
export async function registrarRecepcion(f: FormData) {
  const r = await recepcionCore(f);
  volver(r.ruta, r);
}

export async function guardarMuestraRecepcion(f: FormData) {
  const { supabase } = await sesionBodega();
  const { error } = await supabase
    .from('recepciones_uva')
    .update({ brix: nro(f, 'brix'), acidez: nro(f, 'acidez'), ph: nro(f, 'ph'), sanidad: txt(f, 'sanidad'), temperatura: nro(f, 'temperatura'), observaciones: txt(f, 'observaciones') })
    .eq('id', txt(f, 'id')!);
  volver(volverA(f, '/bodega/vendimia/recepciones'), { error: errVendimia(error), ok: 'Muestra guardada' });
}

export async function anularRecepcion(f: FormData) {
  const { supabase } = await sesionBodega();
  const { error } = await supabase.rpc('anular_recepcion_uva', { p_id: txt(f, 'id'), p_motivo: txt(f, 'motivo') ?? '' });
  volver(volverA(f, '/bodega/vendimia/recepciones'), { error: errVendimia(error), ok: 'Pesada anulada' });
}

export async function encubarUva(f: FormData) {
  const { supabase, operaBodega } = await sesionBodega();
  const recepciones = f.getAll('recepcion').map(String).filter(Boolean);
  const ruta = `/bodega/vendimia/encubar?${recepciones.map((r) => `r=${encodeURIComponent(r)}`).join('&')}`;
  if (!operaBodega) volver(ruta, { error: 'Tu usuario puede ver la bodega pero no encubar' });
  const items = json<{ vasija_id: string; litros: number }[]>(f, 'items', []).filter((i) => i.vasija_id && Number(i.litros) > 0);
  if (!items.length) volver(ruta, { error: 'Indicá en qué vasijas entra el mosto y cuántos litros' });
  const destino = txt(f, 'destino');
  const p = {
    recepciones,
    fecha: txt(f, 'fecha'),
    id_cliente: txt(f, 'id_cliente'),
    notas: txt(f, 'notas'),
    lote_id: destino === 'existente' ? txt(f, 'lote_id') : null,
    nombre: txt(f, 'nombre'),
    color: txt(f, 'color'),
    estado: txt(f, 'estado'),
    items,
  };
  const { data, error } = await supabase.rpc('encubar_uva', { p, p_confirmar: bool(f, 'confirmar') });
  if (error) volver(ruta, { error: errVendimia(error) });
  const r = data as { lote_id: string; lote_codigo?: string; estado: string; repetido?: boolean };
  volver(`/bodega/lotes/${r.lote_id}`, {
    ok: r.repetido
      ? 'Ese encubado ya estaba registrado'
      : r.estado === 'confirmado'
        ? `Uva encubada en el lote ${r.lote_codigo ?? ''}`
        : `Uva encubada en el lote ${r.lote_codigo ?? ''}: el ingreso queda pendiente de confirmación del enólogo`,
  });
}

export async function guardarAcuerdo(f: FormData) {
  const { supabase, enologo } = await sesionBodega();
  const ruta = '/bodega/vendimia/acuerdos';
  if (!enologo) volver(ruta, { error: 'Los acuerdos con productores los carga el enólogo' });
  const id = txt(f, 'id');
  const datos = {
    proveedor_id: txt(f, 'proveedor_id'),
    campania: nro(f, 'campania'),
    tipo: txt(f, 'tipo') === 'elaboracion' ? 'elaboracion' : 'compra',
    varietal: txt(f, 'varietal'),
    origen: txt(f, 'origen'),
    kg_estimados: nro(f, 'kg_estimados'),
    notas: txt(f, 'notas'),
    activo: id ? bool(f, 'activo') : true,
  };
  const { error } = id ? await supabase.from('acuerdos_uva').update(datos).eq('id', id) : await supabase.from('acuerdos_uva').insert(datos);
  volver(ruta, { error: errVendimia(error), ok: id ? 'Acuerdo guardado' : 'Acuerdo creado' });
}

async function controlCore(f: FormData): Promise<Res> {
  const { supabase, operaBodega } = await sesionBodega();
  const lote = txt(f, 'lote_id')!;
  const ruta = volverA(f, `/bodega/lotes/${lote}`);
  if (!operaBodega) return { ruta, error: 'Tu usuario puede ver la bodega pero no cargar controles' };
  const cuando = txt(f, 'fecha');
  const { error } = await supabase.from('controles_fermentacion').insert({
    lote_id: lote,
    vasija_id: txt(f, 'vasija_id'),
    // datetime-local llega sin zona: es hora Argentina
    fecha: cuando ? `${cuando}:00-03:00` : undefined,
    densidad: densidad(f, 'densidad'),
    temperatura: nro(f, 'temperatura'),
    brix: nro(f, 'brix'),
    labor: txt(f, 'labor'),
    producto: txt(f, 'producto'),
    dosis: txt(f, 'dosis'),
    notas: txt(f, 'notas'),
    ...(txt(f, 'id_cliente') ? { id_cliente: txt(f, 'id_cliente') } : {}),
  });
  if (repetida(error)) return { ruta, ok: 'El control ya estaba registrado' };
  return { ruta, error: errVendimia(error), ok: 'Control registrado' };
}
export async function registrarControl(f: FormData) {
  const r = await controlCore(f);
  volver(r.ruta, r);
}

export async function borrarControl(f: FormData) {
  const { supabase, enologo } = await sesionBodega();
  const ruta = volverA(f, '/bodega/fermentaciones');
  if (!enologo) volver(ruta, { error: 'Los controles los borra el enólogo' });
  const { error, count } = await supabase.from('controles_fermentacion').delete({ count: 'exact' }).eq('id', txt(f, 'id')!);
  volver(ruta, { error: err(error) ?? (count ? undefined : 'No se pudo borrar el control'), ok: 'Control borrado' });
}

// ---------------------------------------------------------------------
// Liquidaciones de uva y cambio de dueño del vino (0030)
// ---------------------------------------------------------------------
export async function guardarPreciosAcuerdo(f: FormData) {
  const { supabase, interno } = await sesionBodega();
  const ruta = '/bodega/vendimia/acuerdos';
  if (!interno) volver(ruta, { error: 'Los precios los carga el equipo interno' });
  const { error } = await supabase.from('acuerdos_uva_precios').upsert({
    acuerdo_id: txt(f, 'acuerdo_id'),
    precio_kg: nro(f, 'precio_kg'),
    precio_servicio: nro(f, 'precio_servicio'),
    unidad_servicio: txt(f, 'unidad_servicio') === 'litro' ? 'litro' : 'kg',
  });
  volver(ruta, { error: err(error), ok: 'Precios guardados' });
}

export async function cambiarDuenoVino(f: FormData) {
  const { supabase, enologo } = await sesionBodega();
  const lote = txt(f, 'lote_id')!;
  const ruta = `/bodega/lotes/${lote}/dueno`;
  if (!enologo) volver(ruta, { error: 'El cambio de dueño lo registra el enólogo' });
  const vasijas = f.getAll('vasija').map(String);
  const items = vasijas
    .map((v) => ({ vasija_id: v, litros: nro(f, `litros_${v}`) ?? 0, destino_vasija_id: txt(f, `destino_${v}`) }))
    .filter((i) => i.litros > 0);
  if (!items.length) volver(ruta, { error: 'Indicá cuántos litros cambian de dueño' });
  const dueno = txt(f, 'nuevo_dueno');
  const { data, error } = await supabase.rpc('cambiar_dueno_vino', {
    p: {
      lote_id: lote,
      nuevo_dueno: dueno === 'bodega' ? null : dueno,
      nombre: txt(f, 'nombre'),
      motivo: txt(f, 'motivo'),
      notas: txt(f, 'notas'),
      fecha: txt(f, 'fecha'),
      id_cliente: txt(f, 'id_cliente'),
      items,
    },
    p_confirmar: true,
  });
  if (error) volver(ruta, { error: err(error) });
  const r = data as { lote_id: string; numero: number; litros: number };
  volver(`/bodega/lotes/${r.lote_id}`, { ok: `Cambio de dueño registrado (movimiento Nº ${r.numero}). Este es el lote nuevo.` });
}

export async function liquidarUva(f: FormData) {
  const { supabase, interno } = await sesionBodega();
  const tipo = txt(f, 'tipo') === 'elaboracion' ? 'elaboracion' : 'compra';
  const prov = txt(f, 'proveedor_id') ?? '';
  const ruta = `/bodega/liquidaciones/nueva?prov=${encodeURIComponent(prov)}&tipo=${tipo}`;
  if (!interno) volver(ruta, { error: 'Las liquidaciones las hace el equipo interno' });
  const recepciones = f.getAll('recepcion').map(String);
  if (!recepciones.length) volver(ruta, { error: 'Tildá al menos una pesada' });
  const { data, error } = await supabase.rpc('liquidar_uva', {
    p: {
      tipo,
      proveedor_id: prov,
      recepciones,
      fecha: txt(f, 'fecha'),
      precio: nro(f, 'precio'),
      unidad: txt(f, 'unidad'),
      comprobante: txt(f, 'comprobante'),
      vencimiento: txt(f, 'vencimiento'),
      notas: txt(f, 'notas'),
      vino_movimiento_id: txt(f, 'vino_movimiento_id'),
      vino_precio_l: nro(f, 'vino_precio_l'),
    },
  });
  if (error) volver(ruta, { error: err(error) });
  const r = data as { numero: number };
  volver('/bodega/liquidaciones', { ok: `Liquidación Nº ${r.numero} registrada en la cuenta del productor` });
}

export async function anularLiquidacionUva(f: FormData) {
  const { supabase } = await sesionBodega();
  const { error } = await supabase.rpc('anular_liquidacion_uva', { p_id: txt(f, 'id'), p_motivo: txt(f, 'motivo') ?? '' });
  volver('/bodega/liquidaciones', { error: err(error), ok: 'Liquidación anulada' });
}

// ---------------------------------------------------------------------
// Inventario físico (0031)
// ---------------------------------------------------------------------
export async function abrirInventario(f: FormData) {
  const { supabase } = await sesionBodega();
  const alcance = txt(f, 'alcance') ?? '';
  const p = {
    fecha: txt(f, 'fecha'),
    notas: txt(f, 'notas'),
    establecimiento_id: alcance.startsWith('e:') ? alcance.slice(2) : null,
    sector_id: alcance.startsWith('s:') ? alcance.slice(2) : null,
  };
  const { data, error } = await supabase.rpc('abrir_inventario_vino', { p });
  if (error) volver('/bodega/inventario', { error: err(error) });
  const r = data as { id: string; numero: number; vasijas: number };
  volver(`/bodega/inventario/${r.id}`, { ok: `Inventario #${r.numero} abierto con ${r.vasijas} vasijas` });
}

async function medicionCore(f: FormData): Promise<Res> {
  const { supabase } = await sesionBodega();
  const inv = txt(f, 'inventario_id');
  const ruta = volverA(f, `/bodega/inventario/${inv}`);
  let lt = nro(f, 'litros');
  let nota = txt(f, 'nota');
  const cm = nro(f, 'cm');
  // Varilla en cm: la tabla de aforo de la vasija la pasa a litros (0046)
  if (lt === null && cm !== null) {
    const { data, error } = await supabase.rpc('litros_aforo', { p_vasija: txt(f, 'vasija_id'), p_cm: cm });
    if (error) return { ruta, error: err(error) };
    lt = Number(data);
    nota = [`Varilla ${cm.toLocaleString('es-AR')} cm (aforo)`, nota].filter(Boolean).join(' · ');
  }
  const { error } = await supabase.rpc('medir_vasija_inventario', {
    p_inv: inv,
    p_vasija: txt(f, 'vasija_id'),
    p_litros: lt,
    p_metodo: txt(f, 'metodo') ?? 'varilla',
    p_nota: nota,
    p_lote: txt(f, 'lote_id'),
  });
  return { ruta, error: err(error), ok: lt === null ? 'Medición borrada' : `Medición guardada: ${lt.toLocaleString('es-AR')} L` };
}

// ---------------------------------------------------------------------
// Tablas de aforo (0046)
// ---------------------------------------------------------------------
// Puntos pegados desde Excel: un renglón por punto, "cm litros" separados por tab, ; o espacios.
function leerPuntosAforo(texto: string): { cm: number; litros: number }[] {
  // 1.234,5 (es-AR) o 1234.5
  const num = (x: string) => Number(x.includes(',') ? x.replace(/\./g, '').replace(',', '.') : x);
  return texto
    .split(/\r?\n/)
    .map((r) => r.trim())
    .filter((r) => r && /\d/.test(r[0]))
    .map((r) => {
      const [a, b] = r.split(/\t|;|\s+/).filter(Boolean);
      return { cm: num(a ?? ''), litros: num(b ?? '') };
    });
}

export async function guardarAforo(f: FormData) {
  const { supabase } = await sesionBodega();
  const id = txt(f, 'vasija_id');
  const ruta = `/bodega/vasijas/${id}`;
  const modo = txt(f, 'modo') ?? 'puntos';
  const p: Record<string, unknown> = {
    medida: txt(f, 'medida') ?? 'altura',
    altura_total_cm: nro(f, 'altura_total_cm'),
    fecha: txt(f, 'fecha'),
    origen: txt(f, 'origen'),
  };
  if (modo === 'cilindro') p.cilindro = { diametro_cm: nro(f, 'diametro_cm'), altura_cm: nro(f, 'altura_cm'), paso_cm: nro(f, 'paso_cm') ?? 1 };
  else if (modo === 'borrar') p.puntos = [];
  else {
    const puntos = leerPuntosAforo(String(f.get('puntos') ?? ''));
    if (puntos.some((x) => !Number.isFinite(x.cm) || !Number.isFinite(x.litros))) volver(ruta, { error: 'Hay renglones que no se pudieron leer: cada uno lleva cm y litros' });
    if (!puntos.length) volver(ruta, { error: 'Pegá al menos 2 renglones con cm y litros' });
    p.puntos = puntos;
  }
  const { data, error } = await supabase.rpc('guardar_aforo', { p_vasija: id, p });
  volver(ruta, { error: err(error), ok: Number(data) ? `Tabla de aforo guardada con ${data} puntos` : 'Tabla de aforo borrada' });
}
export async function medirVasija(f: FormData) {
  const r = await medicionCore(f);
  volver(r.ruta, r);
}

export async function cerrarInventario(f: FormData) {
  const { supabase } = await sesionBodega();
  const id = txt(f, 'id');
  const { data, error } = await supabase.rpc('cerrar_inventario_vino', { p_inv: id });
  if (error) volver(`/bodega/inventario/${id}`, { error: err(error) });
  const r = data as { numero: number; vasijas: number; diferencia: number; movimiento: number | null };
  volver(`/bodega/inventario/${id}`, {
    ok: r.movimiento
      ? `Inventario cerrado: diferencia neta ${Number(r.diferencia).toLocaleString('es-AR')} L, ajuste N° ${r.movimiento}`
      : 'Inventario cerrado sin diferencias',
  });
}

export async function anularInventario(f: FormData) {
  const { supabase } = await sesionBodega();
  const { error } = await supabase.rpc('anular_inventario_vino', { p_inv: txt(f, 'id'), p_motivo: txt(f, 'motivo') ?? '' });
  volver('/bodega/inventario', { error: err(error), ok: 'Inventario anulado' });
}

// ---------------------------------------------------------------------
// Barricas y órdenes de trabajo (0032)
// ---------------------------------------------------------------------
async function rellenoCore(f: FormData): Promise<Res> {
  const { supabase } = await sesionBodega();
  const ruta = volverA(f, '/bodega/barricas');
  const todas = nro(f, 'litros_todas');
  const barricas = f
    .getAll('b')
    .map(String)
    .map((id) => ({ vasija_id: id, litros: nro(f, `litros_${id}`) ?? todas }))
    .filter((b) => b.litros && b.litros > 0);
  if (!barricas.length) return { ruta, error: 'Tildá las barricas e indicá los litros de cada una (o los mismos para todas).' };
  const { data, error } = await supabase.rpc('rellenar_barricas', {
    p: { origen_vasija_id: txt(f, 'origen'), fecha: txt(f, 'fecha'), notas: txt(f, 'notas'), id_cliente: txt(f, 'id_cliente'), barricas },
    p_confirmar: true,
  });
  if (error) return { ruta, error: err(error) };
  const r = data as { numero: number; litros: number; barricas: number; estado: string; repetido?: boolean };
  if (r.repetido) return { ruta, ok: `El relleno Nº ${r.numero} ya estaba registrado` };
  return {
    ruta,
    ok: `Relleno Nº ${r.numero}: ${Number(r.litros).toLocaleString('es-AR')} L en ${r.barricas} barricas${r.estado === 'pendiente' ? ' (queda pendiente de confirmar)' : ''}`,
  };
}
export async function rellenarBarricas(f: FormData) {
  const r = await rellenoCore(f);
  volver(r.ruta, r);
}

export async function actualizarGrupoBarricas(f: FormData) {
  const { supabase } = await sesionBodega();
  const grupo = txt(f, 'grupo');
  const ruta = volverA(f, '/bodega/barricas');
  const cambios: Record<string, unknown> = {};
  const estado = txt(f, 'estado');
  if (estado) cambios.estado = estado;
  const limpia = txt(f, 'limpia');
  if (limpia) cambios.limpia = limpia === 'si';
  const nuevo = txt(f, 'nuevo_grupo');
  if (nuevo) cambios.grupo = nuevo;
  if (!grupo || !Object.keys(cambios).length) volver(ruta, { error: 'No hay nada para cambiar' });
  const { error, count } = await supabase.from('vasijas').update(cambios, { count: 'exact' }).eq('grupo', grupo).eq('activo', true);
  volver(nuevo ? `/bodega/barricas?g=${encodeURIComponent(nuevo)}` : ruta, { error: err(error), ok: `${count ?? 0} vasijas actualizadas` });
}

export async function guardarOrden(f: FormData) {
  const { supabase } = await sesionBodega();
  const id = txt(f, 'id');
  const { data, error } = await supabase.rpc('guardar_orden_trabajo', {
    p: {
      id, titulo: txt(f, 'titulo'), tipo: txt(f, 'tipo'), descripcion: txt(f, 'descripcion'), lote_id: txt(f, 'lote_id'),
      fecha_programada: txt(f, 'fecha_programada'), prioridad: txt(f, 'prioridad'), asignado_a: txt(f, 'asignado_a'),
      vasijas: f.getAll('vasijas').map(String).filter(Boolean),
    },
  });
  if (error) volver(id ? `/bodega/ordenes?editar=${id}` : '/bodega/ordenes', { error: err(error) });
  volver('/bodega/ordenes', { ok: id ? 'Orden actualizada' : `Orden Nº ${(data as { numero: number }).numero} creada` });
}

export async function avanzarOrden(f: FormData) {
  const { supabase } = await sesionBodega();
  const mov = nro(f, 'movimiento');
  const { error } = await supabase.rpc('avanzar_orden_trabajo', {
    p_id: txt(f, 'id'), p_estado: txt(f, 'estado'), p_nota: txt(f, 'nota'), p_movimiento_numero: mov,
  });
  const ok: Record<string, string> = { en_curso: 'Orden en curso', hecha: 'Orden hecha', cancelada: 'Orden cancelada', pendiente: 'Orden reabierta' };
  volver(volverA(f, '/bodega/ordenes'), { error: err(error), ok: ok[txt(f, 'estado') ?? ''] ?? 'Listo' });
}

// ---------------------------------------------------------------------
// Análisis de laboratorio y catas (0034)
// ---------------------------------------------------------------------
function errAnalisis(e: { message: string } | null) {
  if (!e) return undefined;
  if (e.message.includes('analisis_fechas')) return 'La fecha del resultado no puede ser anterior a la de la muestra.';
  if (e.message.includes('cata_con_dato')) return 'Cargá al menos el puntaje, el dictamen, un defecto o una descripción.';
  if (e.message.includes('parametros_analisis_codigo_key')) return 'Ya hay un parámetro con ese código.';
  if (e.message.includes('parametro_rango')) return 'El mínimo posible tiene que ser menor que el máximo.';
  if (e.message.includes('lo calcula el sistema')) return e.message;
  if (e.message.includes('invalid input syntax for type numeric')) return 'Hay un valor que no es un número.';
  return err(e);
}

async function analisisCore(f: FormData): Promise<Res> {
  const { supabase, operaBodega } = await sesionBodega();
  const muestra = txt(f, 'muestra_id');
  const lote = muestra ? null : txt(f, 'lote_id');
  const ruta = volverA(f, muestra ? `/bodega/muestras/${muestra}` : lote ? `/bodega/lotes/${lote}` : '/bodega/analisis');
  if (!operaBodega) return { ruta, error: 'Tu usuario puede ver la bodega pero no cargar análisis' };
  if (!lote && !muestra) return { ruta, error: 'Elegí el lote' };
  const valores: Record<string, string> = {};
  for (const [k, v] of f.entries()) if (k.startsWith('v_') && typeof v === 'string' && v.trim() !== '') valores[k.slice(2)] = v.trim();
  const { error } = await supabase.rpc('guardar_analisis_vino', {
    p: {
      lote_id: lote,
      muestra_id: muestra,
      vasija_id: muestra ? null : txt(f, 'vasija_id'),
      fecha_muestra: txt(f, 'fecha_muestra'),
      fecha_resultado: txt(f, 'fecha_resultado'),
      laboratorio: txt(f, 'laboratorio'),
      protocolo: txt(f, 'protocolo'),
      motivo: txt(f, 'motivo'),
      notas: txt(f, 'notas'),
      id_cliente: txt(f, 'id_cliente'),
      valores,
    },
  });
  return { ruta, error: errAnalisis(error), ok: 'Análisis registrado' };
}
export async function registrarAnalisis(f: FormData) {
  const r = await analisisCore(f);
  volver(r.ruta, r);
}

export async function borrarAnalisis(f: FormData) {
  const { supabase, enologo } = await sesionBodega();
  const ruta = volverA(f, '/bodega/analisis');
  if (!enologo) volver(ruta, { error: 'Los análisis los borra el enólogo' });
  const { error, count } = await supabase.from('analisis_vino').delete({ count: 'exact' }).eq('id', txt(f, 'id')!);
  volver(ruta, { error: err(error) ?? (count ? undefined : 'No se pudo borrar el análisis'), ok: 'Análisis borrado' });
}

export async function guardarParametro(f: FormData) {
  const { supabase, enologo } = await sesionBodega();
  const ruta = '/bodega/analisis/parametros';
  if (!enologo) volver(ruta, { error: 'Los parámetros los define el enólogo' });
  const id = txt(f, 'id');
  const datos = {
    nombre: txt(f, 'nombre') ?? '',
    unidad: txt(f, 'unidad'),
    decimales: nro(f, 'decimales') ?? 2,
    minimo: nro(f, 'minimo'),
    maximo: nro(f, 'maximo'),
    alerta_min: nro(f, 'alerta_min'),
    alerta_max: nro(f, 'alerta_max'),
    orden: nro(f, 'orden') ?? 100,
    activo: id ? bool(f, 'activo') : true,
    fuente: txt(f, 'fuente'),
    ...(f.has('tolerancia_contraste') ? { tolerancia_contraste: nro(f, 'tolerancia_contraste') } : {}),
  };
  if (Object.values(datos).some((v) => typeof v === 'number' && Number.isNaN(v))) volver(ruta, { error: 'Hay un número mal escrito' });
  const codigo = (txt(f, 'codigo') ?? datos.nombre)
    .toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const { error } = id
    ? await supabase.from('parametros_analisis').update(datos).eq('id', id)
    : await supabase.from('parametros_analisis').insert({ ...datos, codigo });
  volver(ruta, { error: errAnalisis(error), ok: id ? 'Parámetro guardado' : 'Parámetro creado' });
}

export async function guardarLimiteColor(f: FormData) {
  const { supabase, enologo } = await sesionBodega();
  const ruta = '/bodega/analisis/parametros';
  if (!enologo) volver(ruta, { error: 'Los límites los define el enólogo' });
  const fila = {
    parametro_id: txt(f, 'parametro_id'),
    color: txt(f, 'color'),
    alerta_min: nro(f, 'alerta_min'),
    alerta_max: nro(f, 'alerta_max'),
    fuente: txt(f, 'fuente'),
  };
  if (!fila.parametro_id || !fila.color) volver(ruta, { error: 'Elegí el parámetro y el color' });
  if ([fila.alerta_min, fila.alerta_max].some((v) => typeof v === 'number' && Number.isNaN(v))) volver(ruta, { error: 'Hay un número mal escrito' });
  const { error } = await supabase.from('parametros_analisis_limites').upsert(fila, { onConflict: 'parametro_id,color' });
  volver(ruta, { error: errAnalisis(error), ok: 'Límite guardado' });
}

export async function borrarLimiteColor(f: FormData) {
  const { supabase, enologo } = await sesionBodega();
  const ruta = '/bodega/analisis/parametros';
  if (!enologo) volver(ruta, { error: 'Los límites los define el enólogo' });
  const { error, count } = await supabase.from('parametros_analisis_limites').delete({ count: 'exact' })
    .eq('parametro_id', txt(f, 'parametro_id')!).eq('color', txt(f, 'color')!);
  volver(ruta, { error: err(error) ?? (count ? undefined : 'No se pudo quitar el límite'), ok: 'Límite quitado' });
}

const escala = (f: FormData, k: string) => {
  const n = nro(f, k);
  return n != null && n >= 1 && n <= 5 ? Math.round(n) : null;
};
async function cataCore(f: FormData): Promise<Res> {
  const { supabase, operaBodega } = await sesionBodega();
  const muestra = txt(f, 'muestra_id');
  const lote = muestra ? null : txt(f, 'lote_id');
  const ruta = volverA(f, muestra ? `/bodega/muestras/${muestra}` : lote ? `/bodega/lotes/${lote}` : '/bodega/catas');
  if (!operaBodega) return { ruta, error: 'Tu usuario puede ver la bodega pero no cargar catas' };
  if (!lote && !muestra) return { ruta, error: 'Elegí el lote' };
  const puntaje = nro(f, 'puntaje');
  if (puntaje != null && (Number.isNaN(puntaje) || puntaje < 0 || puntaje > 100)) return { ruta, error: 'El puntaje va de 0 a 100' };
  const { error } = await supabase.from('catas').insert({
    ...(muestra ? { muestra_id: muestra } : { lote_id: lote }),
    vasija_id: muestra ? null : txt(f, 'vasija_id'),
    fecha: txt(f, 'fecha') ?? undefined,
    motivo: txt(f, 'motivo') ?? 'seguimiento',
    catadores: txt(f, 'catadores'),
    vista_color: txt(f, 'vista_color'),
    vista_intensidad: escala(f, 'vista_intensidad'),
    limpidez: txt(f, 'limpidez'),
    nariz_intensidad: escala(f, 'nariz_intensidad'),
    nariz_descriptores: txt(f, 'nariz_descriptores'),
    boca_acidez: escala(f, 'boca_acidez'),
    boca_taninos: escala(f, 'boca_taninos'),
    boca_cuerpo: escala(f, 'boca_cuerpo'),
    boca_alcohol: escala(f, 'boca_alcohol'),
    persistencia: escala(f, 'persistencia'),
    equilibrio: escala(f, 'equilibrio'),
    boca_descriptores: txt(f, 'boca_descriptores'),
    defectos: f.getAll('defectos').map(String).filter(Boolean),
    puntaje,
    dictamen: txt(f, 'dictamen'),
    notas: txt(f, 'notas'),
    ...(txt(f, 'id_cliente') ? { id_cliente: txt(f, 'id_cliente') } : {}),
  });
  if (repetida(error)) return { ruta, ok: 'La cata ya estaba registrada' };
  return { ruta, error: errAnalisis(error), ok: 'Cata registrada' };
}
export async function registrarCata(f: FormData) {
  const r = await cataCore(f);
  volver(r.ruta, r);
}

export async function borrarCata(f: FormData) {
  const { supabase, enologo } = await sesionBodega();
  const ruta = volverA(f, '/bodega/catas');
  if (!enologo) volver(ruta, { error: 'Las catas las borra el enólogo' });
  const { error, count } = await supabase.from('catas').delete({ count: 'exact' }).eq('id', txt(f, 'id')!);
  volver(ruta, { error: err(error) ?? (count ? undefined : 'No se pudo borrar la cata'), ok: 'Cata borrada' });
}

// ---------------------------------------------------------------------
// Carga sin conexión (0033): la cola del teléfono reenvía acá lo que se cargó
// sin señal. Devuelve el resultado en vez de redirigir.
// ---------------------------------------------------------------------
const CARGAS: Record<string, (f: FormData) => Promise<Res>> = {
  movimiento: movimientoCore,
  recepcion: recepcionCore,
  control: controlCore,
  medicion: medicionCore,
  relleno: rellenoCore,
  analisis: analisisCore,
  cata: cataCore,
};

export async function sincronizarCargaBodega(tipo: string, campos: [string, string][]): Promise<{ ok?: string; error?: string }> {
  const core = CARGAS[tipo];
  if (!core) return { error: 'Tipo de carga desconocido' };
  const f = new FormData();
  for (const [k, v] of campos) if (typeof k === 'string' && typeof v === 'string') f.append(k, v);
  const r = await core(f);
  if (!r.error) revalidatePath('/bodega', 'layout');
  return r.error ? { error: r.error } : { ok: r.ok };
}

// ---------------------------------------------------------------------
// Reglas y recomendaciones (0036)
// ---------------------------------------------------------------------
function errRegla(e: { message: string; code?: string } | null) {
  if (!e) return undefined;
  if (e.code === 'P0B36') return e.message;
  if (e.message.includes('reglas_bodega_codigo_key')) return 'Ya hay una regla con ese nombre.';
  return err(e);
}

export async function guardarRegla(f: FormData) {
  const { supabase, enologo } = await sesionBodega();
  const id = txt(f, 'id');
  const ruta = '/bodega/recomendaciones/reglas';
  const vuelta = id ? `${ruta}?editar=${id}` : ruta;
  if (!enologo) volver(ruta, { error: 'Las reglas las define el enólogo' });
  const { condiciones, error } = leerCondiciones(txt(f, 'condiciones') ?? '');
  if (error) volver(vuelta, { error });
  const nombre = txt(f, 'nombre') ?? '';
  const datos = {
    nombre,
    recomendacion: txt(f, 'recomendacion') ?? '',
    condiciones,
    color: txt(f, 'color'),
    prioridad: txt(f, 'prioridad') ?? 'normal',
    tipo_orden: txt(f, 'tipo_orden') ?? 'otro',
    titulo_orden: txt(f, 'titulo_orden'),
    fuente: txt(f, 'fuente'),
    orden: nro(f, 'orden') ?? 100,
    ...(id ? { activo: bool(f, 'activo') } : {}),
  };
  const codigo = nombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'regla';
  const { error: e } = id
    ? await supabase.from('reglas_bodega').update(datos).eq('id', id)
    : await supabase.from('reglas_bodega').insert({ ...datos, codigo });
  if (e) volver(vuelta, { error: errRegla(e) });
  volver(ruta, { ok: id ? 'Regla guardada' : 'Regla creada' });
}

export async function borrarRegla(f: FormData) {
  const { supabase, enologo } = await sesionBodega();
  const ruta = '/bodega/recomendaciones/reglas';
  if (!enologo) volver(ruta, { error: 'Las reglas las define el enólogo' });
  const { error, count } = await supabase.from('reglas_bodega').delete({ count: 'exact' }).eq('id', txt(f, 'id')!);
  volver(ruta, { error: err(error) ?? (count ? undefined : 'No se pudo borrar la regla'), ok: 'Regla borrada' });
}

export async function crearOrdenRecomendacion(f: FormData) {
  const { supabase, enologo } = await sesionBodega();
  const lote = txt(f, 'lote_id');
  const ruta = volverA(f, lote ? `/bodega/lotes/${lote}` : '/bodega/recomendaciones');
  if (!enologo) volver(ruta, { error: 'Las órdenes de trabajo las carga el enólogo' });
  const { data: r } = await supabase.from('v_recomendaciones').select('*').eq('lote_id', lote!).eq('regla_id', txt(f, 'regla_id')!).maybeSingle();
  if (!r) volver(ruta, { error: 'La recomendación ya no aplica a este lote' });
  if (r.orden_id) volver(ruta, { error: `Ya está la orden Nº ${r.orden_numero}` });
  const evidencia = ((r.evidencia ?? []) as { codigo: string; valor: number }[]).map((e) => `${e.codigo} ${e.valor}`).join(', ');
  const { data, error } = await supabase.rpc('guardar_orden_trabajo', {
    p: {
      titulo: `${r.titulo_orden ?? r.nombre} · ${r.lote_codigo}`,
      tipo: r.tipo_orden,
      descripcion: `${r.recomendacion}${evidencia ? `\n\nDatos: ${evidencia}.` : ''}`,
      lote_id: r.lote_id,
      prioridad: r.prioridad,
      regla_id: r.regla_id,
    },
  });
  volver(ruta, { error: err(error), ok: `Orden Nº ${(data as { numero?: number } | null)?.numero ?? ''} creada: asignala desde Órdenes de trabajo` });
}

export async function posponerRecomendacion(f: FormData) {
  const { supabase, enologo } = await sesionBodega();
  const lote = txt(f, 'lote_id');
  const ruta = volverA(f, '/bodega/recomendaciones');
  if (!enologo) volver(ruta, { error: 'Las recomendaciones las pospone el enólogo' });
  const dias = Math.min(365, Math.max(1, nro(f, 'dias') ?? 30));
  const hasta = new Date(Date.now() + dias * 86400000).toISOString().slice(0, 10);
  const { error } = await supabase.from('recomendaciones_pospuestas')
    .upsert({ lote_id: lote, regla_id: txt(f, 'regla_id'), hasta, nota: txt(f, 'nota') }, { onConflict: 'lote_id,regla_id' });
  volver(ruta, { error: err(error), ok: `Pospuesta ${dias} días` });
}

export async function reactivarRecomendacion(f: FormData) {
  const { supabase, enologo } = await sesionBodega();
  const ruta = volverA(f, '/bodega/recomendaciones');
  if (!enologo) volver(ruta, { error: 'Las recomendaciones las maneja el enólogo' });
  const { error } = await supabase.from('recomendaciones_pospuestas').delete().eq('lote_id', txt(f, 'lote_id')!).eq('regla_id', txt(f, 'regla_id')!);
  volver(ruta, { error: err(error), ok: 'Recomendación reactivada' });
}

// ---------------------------------------------------------------------
// Muestras de vino a granel (0037): recepción, precio (solo internos),
// evaluación del enólogo, decisión de compra del admin y vino recibido.
// ---------------------------------------------------------------------
function errMuestra(e: { code?: string; message: string } | null) {
  if (!e) return undefined;
  if (e.code === 'P0B37') return e.message;
  if (e.message.includes('muestra_proveedor')) return 'Elegí el proveedor o escribí su nombre.';
  if (e.message.includes('litros_ofrecidos')) return 'Indicá los litros ofrecidos.';
  if (e.message.includes('muestra_comprada')) return 'Indicá los litros comprados.';
  return errAnalisis(e);
}

export async function guardarMuestra(f: FormData) {
  const { supabase, operaBodega, interno, enologo, admin } = await sesionBodega();
  const id = txt(f, 'id');
  const ruta = id ? `/bodega/muestras/${id}` : '/bodega/muestras/nueva';
  if (id ? !(enologo || admin) : !(operaBodega || interno)) volver(ruta, { error: 'Tu usuario no puede cargar muestras' });
  const datos = {
    proveedor_id: txt(f, 'proveedor_id'),
    proveedor_nombre: txt(f, 'proveedor_id') ? null : txt(f, 'proveedor_nombre'),
    color: txt(f, 'color'),
    varietal: txt(f, 'varietal'),
    anada: nro(f, 'anada'),
    origen: txt(f, 'origen'),
    descripcion: txt(f, 'descripcion'),
    litros_ofrecidos: nro(f, 'litros_ofrecidos'),
    fecha_recepcion: txt(f, 'fecha_recepcion') ?? undefined,
    oferta_vence: txt(f, 'oferta_vence'),
    ubicacion: txt(f, 'ubicacion'),
    notas: txt(f, 'notas'),
  };
  if ([datos.anada, datos.litros_ofrecidos].some((v) => typeof v === 'number' && Number.isNaN(v))) volver(ruta, { error: 'Hay un número mal escrito' });
  let muestraId = id;
  if (id) {
    const { error } = await supabase.from('muestras_vino').update(datos).eq('id', id);
    if (error) volver(ruta, { error: errMuestra(error) });
  } else {
    const { data, error } = await supabase.from('muestras_vino').insert(datos).select('id').single();
    if (error || !data) volver(ruta, { error: errMuestra(error) ?? 'No se pudo guardar la muestra' });
    muestraId = data.id as string;
  }
  // El precio de la oferta va aparte: solo lo ven y cargan los internos.
  const precio = nro(f, 'precio_litro');
  if (interno && !id && precio != null) {
    if (Number.isNaN(precio)) volver(`/bodega/muestras/${muestraId}`, { error: 'La muestra quedó cargada pero el precio está mal escrito' });
    const { error } = await supabase.from('muestras_vino_precios').insert({
      muestra_id: muestraId, precio_litro: precio, moneda: txt(f, 'moneda') ?? 'ARS', condiciones: txt(f, 'condiciones'),
    });
    if (error) volver(`/bodega/muestras/${muestraId}`, { error: `La muestra quedó cargada pero no el precio: ${err(error)}` });
  }
  volver(`/bodega/muestras/${muestraId}`, { ok: id ? 'Muestra guardada' : 'Muestra registrada' });
}

export async function guardarPrecioMuestra(f: FormData) {
  const { supabase, interno } = await sesionBodega();
  const id = txt(f, 'muestra_id')!;
  const ruta = `/bodega/muestras/${id}`;
  if (!interno) volver(ruta, { error: 'Los precios los cargan los administradores' });
  const precio = nro(f, 'precio_litro');
  if (precio == null || Number.isNaN(precio) || precio < 0) volver(ruta, { error: 'Indicá el precio por litro' });
  const { error } = await supabase.from('muestras_vino_precios').upsert(
    { muestra_id: id, precio_litro: precio, moneda: txt(f, 'moneda') ?? 'ARS', condiciones: txt(f, 'condiciones') },
    { onConflict: 'muestra_id' },
  );
  volver(ruta, { error: errMuestra(error), ok: 'Precio guardado' });
}

export async function evaluarMuestra(f: FormData) {
  const { supabase, enologo } = await sesionBodega();
  const id = txt(f, 'id')!;
  const ruta = `/bodega/muestras/${id}`;
  if (!enologo) volver(ruta, { error: 'La muestra la evalúa el enólogo' });
  const estado = txt(f, 'estado');
  if (!estado || !['aprobada', 'rechazada', 'recibida'].includes(estado)) volver(ruta, { error: 'Elegí aprobar o rechazar' });
  const { error, count } = await supabase.from('muestras_vino').update(
    { estado, calificacion: estado === 'recibida' ? null : txt(f, 'calificacion'), motivo_evaluacion: txt(f, 'motivo_evaluacion') },
    { count: 'exact' },
  ).eq('id', id);
  volver(ruta, {
    error: errMuestra(error) ?? (count ? undefined : 'No se pudo evaluar la muestra'),
    ok: estado === 'aprobada' ? 'Muestra aprobada' : estado === 'rechazada' ? 'Muestra rechazada' : 'La muestra vuelve a evaluación',
  });
}

export async function decidirCompraMuestra(f: FormData) {
  const { supabase, admin } = await sesionBodega();
  const id = txt(f, 'id')!;
  const ruta = `/bodega/muestras/${id}`;
  if (!admin) volver(ruta, { error: 'La decisión de compra la toma un administrador' });
  const estado = txt(f, 'estado');
  if (estado !== 'comprada' && estado !== 'descartada') volver(ruta, { error: 'Elegí comprar o descartar' });
  const litrosComprados = estado === 'comprada' ? nro(f, 'litros_comprados') : null;
  if (litrosComprados != null && Number.isNaN(litrosComprados)) volver(ruta, { error: 'Los litros están mal escritos' });
  const { error, count } = await supabase.from('muestras_vino').update(
    { estado, litros_comprados: litrosComprados, motivo_compra: txt(f, 'motivo_compra') },
    { count: 'exact' },
  ).eq('id', id);
  volver(ruta, {
    error: errMuestra(error) ?? (count ? undefined : 'No se pudo registrar la decisión'),
    ok: estado === 'comprada' ? 'Compra registrada' : 'Muestra descartada',
  });
}

export async function vincularLoteMuestra(f: FormData) {
  const { supabase, enologo } = await sesionBodega();
  const id = txt(f, 'id')!;
  const ruta = `/bodega/muestras/${id}`;
  if (!enologo) volver(ruta, { error: 'El lote lo vincula el enólogo' });
  const { error, count } = await supabase.from('muestras_vino').update({ lote_id: txt(f, 'lote_id') }, { count: 'exact' }).eq('id', id);
  volver(ruta, { error: errMuestra(error) ?? (count ? undefined : 'No se pudo vincular el lote'), ok: txt(f, 'lote_id') ? 'Lote vinculado' : 'Lote desvinculado' });
}

export async function borrarMuestra(f: FormData) {
  const { supabase, enologo } = await sesionBodega();
  const id = txt(f, 'id')!;
  if (!enologo) volver(`/bodega/muestras/${id}`, { error: 'Las muestras las borra el enólogo' });
  const { error, count } = await supabase.from('muestras_vino').delete({ count: 'exact' }).eq('id', id);
  if (error || !count) volver(`/bodega/muestras/${id}`, { error: err(error) ?? 'Solo se borran muestras sin evaluar o rechazadas' });
  volver('/bodega/muestras', { ok: 'Muestra borrada' });
}

// ---------------------------------------------------------------------
// Asistente con IA por lote (0038, capa 2)
// ---------------------------------------------------------------------
export async function consultarAsistenteLote(f: FormData) {
  const { supabase, enologo } = await sesionBodega();
  const lote = txt(f, 'lote_id')!;
  const ruta = `/bodega/lotes/${lote}/asistente`;
  if (!enologo) volver(ruta, { error: 'Al asistente lo consulta el enólogo' });
  if (!iaConfigurada()) volver(ruta, { error: 'Falta configurar la clave de la API de Claude (ANTHROPIC_API_KEY) en Vercel' });
  const pregunta = txt(f, 'pregunta');
  if (pregunta && pregunta.length > 2000) volver(ruta, { error: 'La pregunta es muy larga (hasta 2000 caracteres)' });
  const contexto = await contextoLote(supabase, lote);
  if (!contexto) volver(ruta, { error: 'No se encontró el lote' });
  const { data: c, error } = await supabase.from('consultas_ia_bodega').insert({ lote_id: lote, pregunta, contexto }).select('id').single();
  if (error || !c) volver(ruta, { error: error?.code === 'P0B38' ? error.message : err(error) ?? 'No se pudo registrar la consulta' });
  const r = await consultarAsistente(contexto, pregunta);
  const { error: e2 } = await supabase.from('consultas_ia_bodega').update({
    estado: r.ok ? 'lista' : 'error',
    respuesta: r.ok ? r.respuesta : null,
    error: r.ok ? null : r.error,
    modelo: r.modelo ?? null,
    version_prompt: VERSION_PROMPT,
    tokens_entrada: r.tokensEntrada ?? null,
    tokens_salida: r.tokensSalida ?? null,
  }).eq('id', c.id);
  if (e2) volver(ruta, { error: err(e2) });
  volver(ruta, r.ok ? { ok: 'El asistente respondió' } : { error: r.error });
}

export async function crearOrdenAsistente(f: FormData) {
  const { supabase, enologo } = await sesionBodega();
  const lote = txt(f, 'lote_id')!;
  const ruta = `/bodega/lotes/${lote}/asistente`;
  if (!enologo) volver(ruta, { error: 'Las órdenes de trabajo las carga el enólogo' });
  const { data: c } = await supabase.from('v_consultas_ia_bodega').select('numero,lote_id,lote_codigo,respuesta').eq('id', txt(f, 'consulta_id')!).maybeSingle();
  const a = (c?.respuesta as RespuestaIA | null)?.acciones?.[Number(txt(f, 'accion'))];
  if (!c || !a) volver(ruta, { error: 'No se encontró la acción sugerida' });
  const desc = [
    a.detalle,
    a.ensayo_previo && `Ensayo previo: ${a.ensayo_previo}`,
    a.verificar && `Verificar: ${a.verificar}`,
    `Sugerido por el asistente (consulta Nº ${c.numero}); lo decidió el enólogo.`,
  ].filter(Boolean).join('\n\n');
  const { data, error } = await supabase.rpc('guardar_orden_trabajo', {
    p: { titulo: `${a.titulo} · ${c.lote_codigo}`, tipo: a.tipo_orden, descripcion: desc, lote_id: c.lote_id, prioridad: a.prioridad },
  });
  volver(ruta, { error: err(error), ok: `Orden Nº ${(data as { numero?: number } | null)?.numero ?? ''} creada: asignala desde Órdenes de trabajo` });
}

export async function decidirConsultaIA(f: FormData) {
  const { supabase, enologo } = await sesionBodega();
  const ruta = `/bodega/lotes/${txt(f, 'lote_id')}/asistente`;
  if (!enologo) volver(ruta, { error: 'Lo marca el enólogo' });
  const decision = txt(f, 'decision');
  if (decision !== 'util' && decision !== 'no_util' && decision !== 'pendiente') volver(ruta, { error: 'Elegí si sirvió' });
  const { error, count } = await supabase.from('consultas_ia_bodega').update({ decision, nota_decision: txt(f, 'nota_decision') }, { count: 'exact' }).eq('id', txt(f, 'id')!);
  volver(ruta, { error: errMuestra(error) ?? (count ? undefined : 'No se pudo guardar'), ok: 'Guardado' });
}

export async function guardarConfigIA(f: FormData) {
  const { supabase, admin } = await sesionBodega();
  const ruta = volverA(f, '/bodega');
  if (!admin) volver(ruta, { error: 'Solo un administrador cambia esto' });
  const tope = nro(f, 'consultas_por_dia');
  if (tope == null || Number.isNaN(tope) || tope < 0 || tope > 500) volver(ruta, { error: 'El tope va de 0 a 500 consultas por día' });
  const { error } = await supabase.from('config_ia_bodega').update({ activo: bool(f, 'activo'), consultas_por_dia: Math.round(tope) }).eq('id', true);
  volver(ruta, { error: err(error), ok: 'Configuración del asistente guardada' });
}

// ---------------------------------------------------------------------
// Embotellado (0040): planifican los internos, registra el enólogo, un registrado lo anula el admin
// ---------------------------------------------------------------------
function errEmbotellado(e: { code?: string; message: string } | null) {
  if (!e) return undefined;
  if (e.code === 'P0B40') return e.message;
  if (e.message.includes('Stock insuficiente')) return `${e.message}. Cargá el ingreso de insumos en el depósito o corregí la receta del producto.`;
  return err(e);
}
const vasijasForm = (f: FormData) => {
  const ids = f.getAll('vasija_id').map(String);
  // "1.060,5" o "1060,5" (es-AR) o "1060.5"
  const lts = f.getAll('litros').map((x) => { const t = String(x).trim(); return t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t; });
  return ids.map((vasija_id, i) => ({ vasija_id, litros: lts[i] ?? '' })).filter((v) => v.litros !== '' && Number(v.litros) !== 0);
};

export async function planificarEmbotellado(f: FormData) {
  const { supabase, interno } = await sesionBodega();
  const lote = txt(f, 'lote_id');
  const ruta = `/bodega/embotellados/nuevo?lote=${lote ?? ''}`;
  if (!interno) volver(ruta, { error: 'El embotellado lo planifica un administrador' });
  const { data, error } = await supabase.rpc('planificar_embotellado', {
    p: {
      lote_id: lote,
      producto_id: txt(f, 'producto_id'),
      deposito_id: txt(f, 'deposito_id'),
      botellas_plan: txt(f, 'botellas_plan')?.replace(/\./g, ''),
      fecha_plan: txt(f, 'fecha_plan'),
      lote_etiqueta: txt(f, 'lote_etiqueta'),
      notas: txt(f, 'notas'),
      vasijas: vasijasForm(f),
    },
  });
  if (error || !data) volver(ruta, { error: errEmbotellado(error) ?? 'No se pudo planificar' });
  volver(`/bodega/embotellados/${data}`, { ok: 'Embotellado planificado. Revisá los controles antes de embotellar.' });
}

export async function registrarEmbotellado(f: FormData) {
  const { supabase, enologo } = await sesionBodega();
  const id = txt(f, 'id')!;
  const ruta = `/bodega/embotellados/${id}`;
  if (!enologo) volver(ruta, { error: 'El embotellado lo registra el enólogo' });
  const { data, error } = await supabase.rpc('registrar_embotellado', {
    p_id: id,
    p: {
      fecha: txt(f, 'fecha'),
      botellas: txt(f, 'botellas')?.replace(/\./g, ''),
      vasijas: vasijasForm(f),
      notas: txt(f, 'notas'),
      aceptar_alertas: bool(f, 'aceptar_alertas'),
    },
  });
  if (error) volver(ruta, { error: errEmbotellado(error) });
  const r = data as { movimiento_numero: number; produccion_numero: number; merma_l: number };
  volver(ruta, { ok: `Embotellado registrado: salida de vino #${r.movimiento_numero}, producción #${r.produccion_numero}, merma ${Number(r.merma_l).toLocaleString('es-AR')} L` });
}

export async function anularEmbotellado(f: FormData) {
  const { supabase } = await sesionBodega();
  const id = txt(f, 'id')!;
  const { error } = await supabase.rpc('anular_embotellado', { p_id: id, p_motivo: txt(f, 'motivo') ?? '' });
  volver(`/bodega/embotellados/${id}`, { error: errEmbotellado(error), ok: 'Embotellado anulado' });
}

// ---------------------------------------------------------------------
// Cortes planificados (0042): planifica el enólogo, aprueba el jefe de enología
// ---------------------------------------------------------------------
const numAr = (v: FormDataEntryValue | null) => {
  const t = String(v ?? '').trim();
  if (t === '') return null;
  return Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t);
};

export async function crearCorte(f: FormData) {
  const { supabase, enologo } = await sesionBodega();
  if (!enologo) volver('/bodega/cortes', { error: 'Los cortes los planifica el enólogo' });
  const lote = txt(f, 'lote_id');
  const { data, error } = await supabase.rpc('guardar_corte', {
    p: { nombre: txt(f, 'nombre'), fecha_plan: txt(f, 'fecha_plan'), lotes: lote ? [{ lote_id: lote, litros: 0 }] : [] },
  });
  if (error || !data) volver('/bodega/cortes/nuevo', { error: err(error) ?? 'No se pudo crear' });
  volver(`/bodega/cortes/${data}`, { ok: 'Borrador creado. Sumá los lotes candidatos y el destino.' });
}

// Lotes en litros o en % de un total; destinos (con una sola vasija sin litros, recibe todo)
export async function guardarCorte(f: FormData) {
  const { supabase } = await sesionBodega();
  const id = txt(f, 'id')!;
  const ruta = `/bodega/cortes/${id}`;
  const total = numAr(f.get('total'));
  const ids = f.getAll('lote_id').map(String);
  const lts = f.getAll('litros_lote');
  const pcts = f.getAll('pct_lote');
  const mins = f.getAll('min_pct');
  const maxs = f.getAll('max_pct');
  const quitar = new Set(f.getAll('quitar').map(String));
  const lotes = ids.map((lote_id, i) => {
    const pct = numAr(pcts[i] ?? null);
    const lt = total != null && pct != null ? Math.round(total * pct) / 100 : numAr(lts[i] ?? null);
    return { lote_id, litros: lt ?? 0, min_pct: numAr(mins[i] ?? null), max_pct: numAr(maxs[i] ?? null) };
  }).filter((l) => !quitar.has(l.lote_id));
  const nuevo = txt(f, 'nuevo_lote');
  if (nuevo && !lotes.some((l) => l.lote_id === nuevo)) lotes.push({ lote_id: nuevo, litros: 0, min_pct: null, max_pct: null });
  if (lotes.some((l) => l.litros == null || Number.isNaN(l.litros) || l.litros < 0)) volver(ruta, { error: 'Revisá los litros de los lotes' });

  const suma = Math.round(lotes.reduce((a, l) => a + l.litros, 0) * 100) / 100;
  const vids = f.getAll('dest_vasija').map(String);
  const vlts = f.getAll('dest_litros');
  let destinos = vids.map((vasija_id, i) => ({ vasija_id, litros: numAr(vlts[i] ?? null) })).filter((d) => d.vasija_id && !quitar.has(d.vasija_id));
  const nuevaVas = txt(f, 'nueva_vasija');
  if (nuevaVas && !destinos.some((d) => d.vasija_id === nuevaVas)) destinos.push({ vasija_id: nuevaVas, litros: null });
  if (destinos.length === 1 && suma > 0) destinos = [{ ...destinos[0], litros: suma }];
  const { error } = await supabase.rpc('guardar_corte', {
    p: {
      id,
      nombre: txt(f, 'nombre'), nombre_lote: txt(f, 'nombre_lote'), color: txt(f, 'color'), estado_lote: txt(f, 'estado_lote'),
      fecha_plan: txt(f, 'fecha_plan'), notas: txt(f, 'notas'),
      lotes,
      destinos: destinos.filter((d) => (d.litros ?? 0) > 0),
    },
  });
  volver(ruta, { error: err(error), ok: 'Borrador guardado' });
}

export async function aplicarMezclaCorte(f: FormData) {
  const { supabase } = await sesionBodega();
  const id = txt(f, 'id')!;
  const { error } = await supabase.rpc('aplicar_mezcla_corte', { p_corte: id, p_mezcla: json(f, 'mezcla', []) });
  volver(`/bodega/cortes/${id}`, { error: err(error), ok: 'Sugerencia aplicada al borrador' });
}

export async function guardarPruebaCorte(f: FormData) {
  const { supabase } = await sesionBodega();
  const id = txt(f, 'id')!;
  const valores: Record<string, number> = {};
  for (const [k, v] of f.entries()) {
    if (!k.startsWith('v_')) continue;
    const n = numAr(v);
    if (n != null && !Number.isNaN(n)) valores[k.slice(2)] = n;
  }
  const { error } = await supabase.rpc('guardar_prueba_corte', {
    p_corte: id,
    p: { fecha: txt(f, 'fecha'), puntaje: nro(f, 'puntaje'), notas: txt(f, 'notas'), valores },
  });
  volver(`/bodega/cortes/${id}#prueba`, { error: err(error), ok: 'Corte de prueba guardado' });
}

export async function aprobarCorte(f: FormData) {
  const { supabase, jefeEnologia } = await sesionBodega();
  const id = txt(f, 'id')!;
  const ruta = `/bodega/cortes/${id}`;
  if (!jefeEnologia) volver(ruta, { error: 'El corte lo aprueba el jefe de enología' });
  const { data, error } = await supabase.rpc('aprobar_corte', { p_corte: id });
  if (error) volver(ruta, { error: err(error) });
  volver(ruta, { ok: `Corte aprobado: movimiento #${(data as { numero: number }).numero} pendiente, los litros quedan reservados` });
}

export async function ejecutarCorte(f: FormData) {
  const { supabase } = await sesionBodega();
  const id = txt(f, 'id')!;
  const { error } = await supabase.rpc('ejecutar_corte', { p_corte: id });
  volver(`/bodega/cortes/${id}`, { error: err(error), ok: 'Corte ejecutado: nació el lote nuevo' });
}

export async function descartarCorte(f: FormData) {
  const { supabase } = await sesionBodega();
  const id = txt(f, 'id')!;
  const { error } = await supabase.rpc('descartar_corte', { p_corte: id, p_motivo: txt(f, 'motivo') ?? '' });
  volver(`/bodega/cortes/${id}`, { error: err(error), ok: 'Corte descartado' });
}

// ---------------------------------------------------------------------
// Costos de bodega (0043): insumos enológicos y costo por lote
// ---------------------------------------------------------------------
export async function registrarUsoInsumo(f: FormData) {
  const { supabase, operaBodega } = await sesionBodega();
  const ruta = volverA(f, '/bodega/insumos');
  if (!operaBodega) volver(ruta, { error: 'Tu usuario no registra usos de insumos' });
  const { data, error } = await supabase.rpc('registrar_uso_insumo', {
    p: { lote_id: txt(f, 'lote_id'), insumo_id: txt(f, 'insumo_id'), cantidad: nro(f, 'cantidad'), fecha: txt(f, 'fecha'), notas: txt(f, 'notas') },
  });
  volver(ruta, { error: err(error), ok: `Uso de insumo Nº ${(data as { numeros?: string } | null)?.numeros ?? ''} registrado` });
}

export async function anularUsoInsumo(f: FormData) {
  const { supabase } = await sesionBodega();
  const { error } = await supabase.rpc('anular_uso_insumo', { p_id: txt(f, 'id'), p_motivo: txt(f, 'motivo') ?? '' });
  volver(volverA(f, '/bodega/insumos'), { error: err(error), ok: 'Uso anulado: el insumo vuelve al depósito' });
}

async function soloInterno(ruta: string) {
  const s = await sesionBodega();
  if (!s.interno) volver(ruta, { error: 'Los costos los carga la administración' });
  return s.supabase;
}

export async function guardarTarifaCosto(f: FormData) {
  const ruta = '/bodega/costos?tab=config';
  const supabase = await soloInterno(ruta);
  const fila = {
    vigente_desde: txt(f, 'vigente_desde'),
    elaboracion_kg: nro(f, 'elaboracion_kg') ?? 0,
    guarda_litro_mes: nro(f, 'guarda_litro_mes') ?? 0,
    guarda_barrica_litro_mes: nro(f, 'guarda_barrica_litro_mes') ?? 0,
    tasa_anual: nro(f, 'tasa_anual') ?? 0,
    notas: txt(f, 'notas'),
  };
  if (!fila.vigente_desde) volver(ruta, { error: 'Indicá desde qué fecha rige la tarifa' });
  const { error } = await supabase.from('tarifas_costo_bodega').upsert(fila, { onConflict: 'vigente_desde' });
  volver(ruta, { error: err(error), ok: 'Tarifas guardadas' });
}

export async function borrarTarifaCosto(f: FormData) {
  const ruta = '/bodega/costos?tab=config';
  const supabase = await soloInterno(ruta);
  const { error } = await supabase.from('tarifas_costo_bodega').delete().eq('id', txt(f, 'id')!);
  volver(ruta, { error: err(error), ok: 'Tarifa borrada' });
}

export async function guardarPrecioUvaPropia(f: FormData) {
  const ruta = '/bodega/costos?tab=config';
  const supabase = await soloInterno(ruta);
  const campania = nro(f, 'campania');
  const precio = nro(f, 'precio_kg');
  if (!campania || precio == null) volver(ruta, { error: 'Indicá la campaña y el precio por kg' });
  const { error } = await supabase.from('costos_uva_propia')
    .upsert({ campania, varietal: txt(f, 'varietal') ?? '', precio_kg: precio, actualizado_en: new Date().toISOString() }, { onConflict: 'campania,varietal' });
  volver(ruta, { error: err(error), ok: 'Precio de la uva propia guardado' });
}

export async function borrarPrecioUvaPropia(f: FormData) {
  const ruta = '/bodega/costos?tab=config';
  const supabase = await soloInterno(ruta);
  const { error } = await supabase.from('costos_uva_propia').delete().eq('campania', nro(f, 'campania')!).eq('varietal', txt(f, 'varietal') ?? '');
  volver(ruta, { error: err(error), ok: 'Precio borrado' });
}

export async function guardarDepositoInsumosBodega(f: FormData) {
  const ruta = '/bodega/costos?tab=config';
  const supabase = await soloInterno(ruta);
  const { error } = await supabase.from('config_costos_bodega')
    .update({ deposito_insumos_id: txt(f, 'deposito_id'), actualizado_en: new Date().toISOString() }).eq('id', true);
  volver(ruta, { error: err(error), ok: 'Depósito de insumos de bodega guardado' });
}

export async function guardarOrigenLote(f: FormData) {
  const lote = txt(f, 'lote_id')!;
  const ruta = volverA(f, `/bodega/lotes/${lote}`);
  const supabase = await soloInterno(ruta);
  const precio = nro(f, 'precio_litro');
  const { error } = precio == null
    ? await supabase.from('costos_origen_lote').delete().eq('lote_id', lote)
    : await supabase.from('costos_origen_lote')
        .upsert({ lote_id: lote, precio_litro: precio, notas: txt(f, 'notas'), actualizado_en: new Date().toISOString() });
  volver(ruta, { error: err(error), ok: precio == null ? 'Precio de origen borrado' : 'Precio de origen guardado' });
}

export async function agregarCargoLote(f: FormData) {
  const lote = txt(f, 'lote_id')!;
  const ruta = volverA(f, `/bodega/lotes/${lote}`);
  const supabase = await soloInterno(ruta);
  const { error } = await supabase.from('costos_lote_cargos').insert({
    lote_id: lote, fecha: txt(f, 'fecha') ?? undefined, concepto: txt(f, 'concepto') ?? 'otros',
    importe: nro(f, 'importe'), descripcion: txt(f, 'descripcion'),
  });
  volver(ruta, { error: err(error), ok: 'Cargo agregado al costo del lote' });
}

export async function borrarCargoLote(f: FormData) {
  const ruta = volverA(f, '/bodega/costos');
  const supabase = await soloInterno(ruta);
  const { error } = await supabase.from('costos_lote_cargos').delete().eq('id', txt(f, 'id')!);
  volver(ruta, { error: err(error), ok: 'Cargo borrado' });
}
