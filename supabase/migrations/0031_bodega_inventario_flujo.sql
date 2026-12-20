-- =====================================================================
-- 0031 · Bodega: inventario físico de vasijas, flujo del vino y tablero general
--   inventarios_vino        un recuento (de toda la bodega, un establecimiento o un
--                           sector). Al abrirlo se copia el saldo de cada vasija;
--                           el operario carga lo medido (varilla, caudalímetro…)
--                           vasija por vasija (desde el QR de la vasija) y el
--                           enólogo lo cierra: las diferencias entran como UN
--                           movimiento 'ajuste' confirmado (con los controles de
--                           siempre) y quedan guardadas por vasija.
--   flujo_vino(desde,hasta) balance de litros del período para el diagrama de
--                           flujo: existencia al inicio + entradas = salidas +
--                           mermas + existencia al final.
--   resumen_bodega()        tablero general: flujo, meses, mermas y alertas.
-- Aditiva: no cambia nada de lo existente.
-- =====================================================================

create table if not exists inventarios_vino (
  id                 uuid primary key default gen_random_uuid(),
  numero             bigint generated always as identity,
  fecha              date not null default current_date,
  establecimiento_id uuid references establecimientos(id),
  sector_id          uuid references sectores(id),
  estado             text not null default 'abierto' check (estado in ('abierto','cerrado','anulado')),
  notas              text,
  ajuste_mov_id      uuid references movimientos_vino(id),
  creado_por         uuid references perfiles(id) default auth.uid(),
  created_at         timestamptz not null default now(),
  cerrado_por        uuid references perfiles(id),
  cerrado_en         timestamptz,
  motivo_anulacion   text
);
create unique index if not exists inventarios_vino_numero on inventarios_vino (numero);

create table if not exists inventario_vino_items (
  inventario_id  uuid not null references inventarios_vino(id) on delete cascade,
  vasija_id      uuid not null references vasijas(id),
  litros_sistema numeric(14,2) not null,              -- saldo al abrir
  litros_medidos numeric(14,2) check (litros_medidos is null or litros_medidos >= 0),
  metodo         text check (metodo is null or metodo in ('varilla','caudalimetro','visual','otro')),
  nota           text,
  lote_id        uuid references lotes_vino(id),      -- de qué lote es el vino hallado en una vasija vacía
  medido_por     uuid references perfiles(id),
  medido_en      timestamptz,
  saldo_cierre   numeric(14,2),                       -- saldo del sistema al cerrar
  diferencia     numeric(14,2),                       -- medido − saldo al cerrar
  primary key (inventario_id, vasija_id)
);
create index if not exists inventario_vino_items_vasija on inventario_vino_items (vasija_id);

alter table inventarios_vino enable row level security;
alter table inventario_vino_items enable row level security;
create policy lee on inventarios_vino for select to authenticated using (ve_bodega());
create policy lee on inventario_vino_items for select to authenticated using (ve_bodega());
revoke all on inventarios_vino, inventario_vino_items from anon, authenticated;
grant select on inventarios_vino, inventario_vino_items to authenticated;

-- ---------------------------------------------------------------------
--   p = { fecha?, establecimiento_id?, sector_id?, notas? }
-- ---------------------------------------------------------------------
create or replace function abrir_inventario_vino(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_est uuid := nullif(p->>'establecimiento_id', '')::uuid; v_sec uuid := nullif(p->>'sector_id', '')::uuid;
  q inventarios_vino%rowtype; v_n int; v_otra text;
begin
  if not es_enologo() then raise exception 'El inventario lo abre el enólogo'; end if;
  if v_sec is not null then
    select s.establecimiento_id into v_est from sectores s where s.id = v_sec;
    if not found then raise exception 'El sector no existe'; end if;
  elsif v_est is not null and not exists (select 1 from establecimientos where id = v_est) then
    raise exception 'El establecimiento no existe';
  end if;

  -- una vasija no puede estar en dos recuentos abiertos
  select string_agg(distinct v.codigo, ', ') into v_otra
    from vasijas v join sectores s on s.id = v.sector_id
    join inventario_vino_items i on i.vasija_id = v.id
    join inventarios_vino o on o.id = i.inventario_id and o.estado = 'abierto'
   where v.activo and (v_sec is null or v.sector_id = v_sec) and (v_est is null or s.establecimiento_id = v_est);
  if v_otra is not null then raise exception 'Estas vasijas ya están en un inventario abierto: %', v_otra; end if;

  insert into inventarios_vino (fecha, establecimiento_id, sector_id, notas)
  values (coalesce((p->>'fecha')::date, current_date), v_est, v_sec, nullif(btrim(p->>'notas'), ''))
  returning * into q;
  insert into inventario_vino_items (inventario_id, vasija_id, litros_sistema)
  select q.id, v.id, v.litros
    from v_vasijas v
   where v.activo and (v_sec is null or v.sector_id = v_sec) and (v_est is null or v.establecimiento_id = v_est);
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'No hay vasijas activas para inventariar'; end if;
  return jsonb_build_object('id', q.id, 'numero', q.numero, 'vasijas', v_n);
end $$;

-- Carga (o borra, con litros null) lo medido en una vasija.
create or replace function medir_vasija_inventario(p_inv uuid, p_vasija uuid, p_litros numeric,
  p_metodo text default 'varilla', p_nota text default null, p_lote uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_est text; v_cap numeric; v_cod text;
begin
  if not opera_bodega() then raise exception 'Sin permiso para cargar el inventario'; end if;
  select estado into v_est from inventarios_vino where id = p_inv for update;
  if not found then raise exception 'El inventario no existe'; end if;
  if v_est <> 'abierto' then raise exception 'El inventario ya está %', v_est; end if;
  select v.capacidad_l, v.codigo into v_cap, v_cod from vasijas v
    join inventario_vino_items i on i.vasija_id = v.id and i.inventario_id = p_inv where v.id = p_vasija;
  if not found then raise exception 'La vasija no está en este inventario'; end if;
  if p_litros is not null and (p_litros < 0 or p_litros > v_cap) then
    raise exception 'En % caben % L: revisá lo medido', v_cod, v_cap;
  end if;
  if p_lote is not null and not exists (select 1 from lotes_vino where id = p_lote) then raise exception 'El lote no existe'; end if;
  update inventario_vino_items
     set litros_medidos = p_litros,
         metodo = case when p_litros is null then null else coalesce(nullif(p_metodo, ''), 'varilla') end,
         nota = nullif(btrim(p_nota), ''), lote_id = p_lote,
         medido_por = case when p_litros is null then null else auth.uid() end,
         medido_en = case when p_litros is null then null else now() end
   where inventario_id = p_inv and vasija_id = p_vasija;
end $$;

-- Cierra el recuento: lo medido contra el saldo de ese momento; las diferencias van en un ajuste.
create or replace function cerrar_inventario_vino(p_inv uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  q inventarios_vino%rowtype; r record; e record; v_items jsonb := '[]'::jsonb;
  v_total numeric; v_dif numeric; v_resto numeric; v_parte numeric; v_n int; v_k int;
  v_cod text; v_mov jsonb; v_neto numeric := 0; v_vasijas int := 0;
begin
  if not es_enologo() then raise exception 'El inventario lo cierra el enólogo'; end if;
  select * into q from inventarios_vino where id = p_inv for update;
  if not found then raise exception 'El inventario no existe'; end if;
  if q.estado <> 'abierto' then raise exception 'El inventario ya está %', q.estado; end if;
  if not exists (select 1 from inventario_vino_items where inventario_id = p_inv and litros_medidos is not null) then
    raise exception 'No hay ninguna vasija medida';
  end if;
  perform 1 from vasijas where id in (select vasija_id from inventario_vino_items where inventario_id = p_inv) order by id for update;

  select string_agg(distinct v.codigo, ', ') into v_cod
    from inventario_vino_items i join vasijas v on v.id = i.vasija_id
    join movimiento_vino_items mi on mi.vasija_id = i.vasija_id
    join movimientos_vino m on m.id = mi.movimiento_id and m.estado = 'pendiente'
   where i.inventario_id = p_inv and i.litros_medidos is not null;
  if v_cod is not null then
    raise exception 'Hay movimientos pendientes en %: confirmalos o anulalos antes de cerrar', v_cod;
  end if;
  select string_agg(distinct v.codigo, ', ') into v_cod
    from inventario_vino_items i join vasijas v on v.id = i.vasija_id
    join movimiento_vino_items mi on mi.vasija_id = i.vasija_id
    join movimientos_vino m on m.id = mi.movimiento_id and m.estado = 'confirmado'
   where i.inventario_id = p_inv and i.litros_medidos is not null
     and coalesce(m.confirmado_en, m.created_at) > i.medido_en;
  if v_cod is not null then
    raise exception 'Se movió vino en % después de medir: volvé a medir esas vasijas', v_cod;
  end if;

  for r in select i.*, v.codigo from inventario_vino_items i join vasijas v on v.id = i.vasija_id
            where i.inventario_id = p_inv and i.litros_medidos is not null order by v.codigo loop
    select coalesce(sum(saldo), 0), count(*) into v_total, v_n from v_existencias where vasija_id = r.vasija_id and saldo > 0;
    v_dif := r.litros_medidos - v_total;
    update inventario_vino_items set saldo_cierre = v_total, diferencia = v_dif
     where inventario_id = p_inv and vasija_id = r.vasija_id;
    v_vasijas := v_vasijas + 1;
    continue when v_dif = 0;
    v_neto := v_neto + v_dif;
    if v_n = 0 then
      if r.lote_id is null then
        raise exception 'En % se midieron % L pero el sistema la tiene vacía: indicá de qué lote es', r.codigo, r.litros_medidos;
      end if;
      v_items := v_items || jsonb_build_object('lote_id', r.lote_id, 'vasija_id', r.vasija_id, 'litros', v_dif);
    else
      -- la diferencia se reparte entre los lotes de la vasija según sus litros
      v_resto := v_dif; v_k := 0;
      for e in select lote_id, saldo from v_existencias where vasija_id = r.vasija_id and saldo > 0 order by saldo, lote_id loop
        v_k := v_k + 1;
        v_parte := case when v_k = v_n then v_resto else round(v_dif * e.saldo / v_total, 2) end;
        v_resto := v_resto - v_parte;
        if v_parte <> 0 then
          v_items := v_items || jsonb_build_object('lote_id', e.lote_id, 'vasija_id', r.vasija_id, 'litros', v_parte);
        end if;
      end loop;
    end if;
  end loop;

  if jsonb_array_length(v_items) > 0 then
    v_mov := registrar_movimiento_vino(jsonb_build_object(
      'tipo', 'ajuste', 'fecha_efecto', current_date,
      'motivo', 'Inventario físico #' || q.numero,
      'detalle', jsonb_build_object('inventario_id', q.id),
      'items', v_items), true);
  end if;
  update inventarios_vino set estado = 'cerrado', cerrado_por = auth.uid(), cerrado_en = now(),
         ajuste_mov_id = (v_mov->>'id')::uuid where id = p_inv;
  return jsonb_build_object('numero', q.numero, 'vasijas', v_vasijas, 'diferencia', v_neto,
                            'movimiento', (v_mov->>'numero')::bigint);
end $$;

create or replace function anular_inventario_vino(p_inv uuid, p_motivo text)
returns void language plpgsql security definer set search_path = public as $$
declare v_est text;
begin
  if not es_enologo() then raise exception 'Sin permiso'; end if;
  if coalesce(btrim(p_motivo), '') = '' then raise exception 'Indicá el motivo'; end if;
  select estado into v_est from inventarios_vino where id = p_inv for update;
  if not found then raise exception 'El inventario no existe'; end if;
  if v_est <> 'abierto' then
    raise exception 'Solo se anula un inventario abierto (el ajuste de uno cerrado se anula desde Movimientos)';
  end if;
  update inventarios_vino set estado = 'anulado', motivo_anulacion = btrim(p_motivo) where id = p_inv;
end $$;

create or replace view v_inventarios_vino with (security_invoker = on) as
select q.id, q.numero, q.fecha, q.estado, q.notas, q.establecimiento_id, q.sector_id, q.created_at, q.cerrado_en,
       q.motivo_anulacion, q.ajuste_mov_id,
       e.nombre as establecimiento, s.nombre as sector,
       nombre_perfil(q.creado_por) as creado_por_nombre, nombre_perfil(q.cerrado_por) as cerrado_por_nombre,
       (select m.numero from movimientos_vino m where m.id = q.ajuste_mov_id) as ajuste_numero,
       x.vasijas, x.medidas, x.litros_sistema, x.litros_medidos, x.diferencia, x.con_diferencia
from inventarios_vino q
left join establecimientos e on e.id = q.establecimiento_id
left join sectores s on s.id = q.sector_id
cross join lateral (
  select count(*) as vasijas, count(i.litros_medidos) as medidas,
         sum(i.litros_sistema) as litros_sistema, sum(i.litros_medidos) as litros_medidos,
         sum(i.diferencia) as diferencia, count(*) filter (where i.diferencia <> 0) as con_diferencia
  from inventario_vino_items i where i.inventario_id = q.id
) x;

create or replace view v_inventario_vino_items with (security_invoker = on) as
select i.inventario_id, i.vasija_id, i.litros_sistema, i.litros_medidos, i.metodo, i.nota, i.lote_id,
       i.medido_en, i.saldo_cierre, i.diferencia,
       nombre_perfil(i.medido_por) as medido_por_nombre,
       v.codigo, v.tipo, v.capacidad_l, v.sector, v.sector_orden, v.orden, v.establecimiento, v.qr,
       v.litros as saldo_actual, v.lote_codigo, v.lotes,
       (select l.codigo from lotes_vino l where l.id = i.lote_id) as lote_hallado,
       coalesce(i.diferencia, i.litros_medidos - v.litros) as dif,
       exists (select 1 from movimiento_vino_items mi join movimientos_vino m on m.id = mi.movimiento_id
                where mi.vasija_id = i.vasija_id and m.estado = 'confirmado' and i.diferencia is null
                  and coalesce(m.confirmado_en, m.created_at) > i.medido_en) as movida_despues
from inventario_vino_items i
join v_vasijas v on v.id = i.vasija_id;

grant select on v_inventarios_vino, v_inventario_vino_items to authenticated;
revoke all on v_inventarios_vino, v_inventario_vino_items from anon;

-- ---------------------------------------------------------------------
-- Flujo del vino de un período (para el diagrama). Los movimientos anulados y sus
-- contramovimientos se dejan afuera (se compensan). Trasiegos, cortes, divisiones,
-- tratamientos y cambios de dueño no cambian el total.
-- Códigos: inicial, saldo_inicial, uva, uva_terceros, ingreso, ajuste_mas, inventario_mas
--          → bodega →  salida, merma:<tipo>, ajuste_menos, inventario_menos, final
-- ---------------------------------------------------------------------
create or replace function flujo_vino(p_desde date, p_hasta date)
returns table (origen text, destino text, litros numeric)
language sql stable security invoker set search_path = public as $$
  with it as (
    select m.tipo, m.merma_tipo, m.fecha_efecto, i.litros, m.detalle ? 'inventario_id' as inventario,
           (select l.regimen from lotes_vino l where l.id = i.lote_id) as regimen,
           exists (select 1 from encubados e where e.movimiento_id = m.id) as encubado
    from movimiento_vino_items i
    join movimientos_vino m on m.id = i.movimiento_id
    where m.estado = 'confirmado' and m.anulado_por_mov is null and m.tipo <> 'anulacion'
      and m.fecha_efecto <= p_hasta
  ), cat as (
    select case
             when fecha_efecto < p_desde then 'inicial'
             when tipo = 'saldo_inicial' then 'saldo_inicial'
             when tipo = 'ingreso' and encubado and regimen = 'terceros' then 'uva_terceros'
             when tipo = 'ingreso' and encubado then 'uva'
             when tipo = 'ingreso' then 'ingreso'
             when tipo = 'salida' then 'salida'
             when tipo = 'merma' then 'merma:' || coalesce(merma_tipo, 'otro')
             when tipo = 'ajuste' and inventario then case when litros > 0 then 'inventario_mas' else 'inventario_menos' end
             when tipo = 'ajuste' then case when litros > 0 then 'ajuste_mas' else 'ajuste_menos' end
             else 'interno'
           end as cod, litros
    from it
  ), suma as (
    select cod, sum(litros) as l from cat where cod <> 'interno' group by cod
  )
  select x.origen, x.destino, x.litros from (
    select cod as origen, 'bodega' as destino, l as litros from suma where l > 0 and cod not in ('salida','ajuste_menos','inventario_menos') and cod not like 'merma:%'
    union all
    select 'bodega', cod, -l from suma where l < 0
    union all
    select 'bodega', 'final', coalesce((select sum(l) from suma), 0) + coalesce((select sum(litros) from cat where cod = 'interno'), 0)
  ) x
  where x.litros > 0
  order by x.litros desc;
$$;

-- Tablero general del período: flujo, entradas/salidas por mes, mermas y alertas.
create or replace function resumen_bodega(p_desde date, p_hasta date)
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'flujo', (select coalesce(jsonb_agg(to_jsonb(f)), '[]') from flujo_vino(p_desde, p_hasta) f),
    'meses', (
      select coalesce(jsonb_agg(jsonb_build_object('mes', mes, 'entradas', entradas, 'salidas', salidas,
                                                   'mermas', mermas, 'ajustes', ajustes) order by mes), '[]')
      from (
        select to_char(date_trunc('month', m.fecha_efecto), 'YYYY-MM') as mes,
               coalesce(sum(i.litros) filter (where m.tipo in ('ingreso','saldo_inicial')), 0) as entradas,
               coalesce(-sum(i.litros) filter (where m.tipo = 'salida'), 0) as salidas,
               coalesce(-sum(i.litros) filter (where m.tipo = 'merma'), 0) as mermas,
               coalesce(sum(i.litros) filter (where m.tipo = 'ajuste'), 0) as ajustes
        from movimiento_vino_items i join movimientos_vino m on m.id = i.movimiento_id
        where m.estado = 'confirmado' and m.anulado_por_mov is null and m.tipo <> 'anulacion'
          and m.fecha_efecto between p_desde and p_hasta
        group by 1
      ) z
    ),
    'movimientos', (select count(*) from movimientos_vino m where m.fecha_efecto between p_desde and p_hasta
                      and m.estado = 'confirmado' and m.tipo <> 'anulacion'),
    'pendientes', (select count(*) from movimientos_vino where estado = 'pendiente'),
    'pendientes_viejos', (select count(*) from movimientos_vino where estado = 'pendiente' and created_at < now() - interval '48 hours'),
    'fermentaciones_sin_control', (
      select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'codigo', l.codigo, 'nombre', l.nombre,
                                                   'ultimo', u.ultimo) order by l.codigo), '[]')
      from v_lotes l
      left join lateral (select max(c.fecha) as ultimo from controles_fermentacion c where c.lote_id = l.id) u on true
      where l.estado in ('mosto','en_fermentacion') and l.litros > 0
        and (u.ultimo is null or u.ultimo < now() - interval '24 hours')
    ),
    'lotes_quietos', (
      select count(*) from v_lotes l where l.litros > 0
        and not exists (select 1 from movimiento_vino_items i join movimientos_vino m on m.id = i.movimiento_id
                         where i.lote_id = l.id and m.estado = 'confirmado' and m.fecha_efecto > current_date - 180)
    ),
    'vasijas_no_operativas', (select count(*) from vasijas where activo and estado <> 'operativa'),
    'vasijas_vacias_sucias', (select count(*) from v_vasijas where activo and estado = 'operativa' and litros = 0 and not limpia),
    'inventarios_abiertos', (select count(*) from inventarios_vino where estado = 'abierto'),
    'ultimo_inventario', (
      select to_jsonb(x) from (
        select id, numero, cerrado_en, litros_sistema, litros_medidos, diferencia, vasijas, con_diferencia
        from v_inventarios_vino where estado = 'cerrado' order by cerrado_en desc limit 1
      ) x
    )
  );
$$;

revoke execute on function abrir_inventario_vino(jsonb), medir_vasija_inventario(uuid, uuid, numeric, text, text, uuid),
  cerrar_inventario_vino(uuid), anular_inventario_vino(uuid, text), flujo_vino(date, date), resumen_bodega(date, date)
  from public, anon, authenticated;
grant execute on function abrir_inventario_vino(jsonb), medir_vasija_inventario(uuid, uuid, numeric, text, text, uuid),
  cerrar_inventario_vino(uuid), anular_inventario_vino(uuid, text), flujo_vino(date, date), resumen_bodega(date, date)
  to authenticated;
