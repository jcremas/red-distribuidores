'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { sesionBodega } from '@/lib/auth';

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

export async function registrarMovimientoVino(f: FormData) {
  const { supabase, operaBodega } = await sesionBodega();
  const tipo = txt(f, 'tipo') ?? '';
  const ruta = `/bodega/movimientos/nuevo?tipo=${encodeURIComponent(tipo)}`;
  if (!operaBodega) volver(ruta, { error: 'Tu usuario puede ver la bodega pero no registrar movimientos' });
  const itemsMov = json<Item[]>(f, 'items', []);
  if (!itemsMov.length) volver(ruta, { error: 'Cargá al menos un renglón con vasija y litros' });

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
  if (error) volver(ruta, { error: err(error) });
  const r = data as { id: string; numero: number; estado: string; lote_id: string | null; repetido?: boolean };
  const msg = r.repetido
    ? `El movimiento Nº ${r.numero} ya estaba registrado`
    : r.estado === 'confirmado'
      ? `Movimiento Nº ${r.numero} registrado y confirmado`
      : `Movimiento Nº ${r.numero} registrado: queda pendiente de confirmación del enólogo`;
  volver(r.lote_id ? `/bodega/lotes/${r.lote_id}` : '/bodega/movimientos', { ok: msg });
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
