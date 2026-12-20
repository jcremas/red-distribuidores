-- =====================================================================
-- 0028 · Bodega: importación inicial (fase 0 del plan)
--   El enólogo pega o sube las planillas que armó en el relevamiento:
--   1) importar_vasijas(filas, probar): crea los establecimientos y sectores que
--      falten y crea o actualiza cada vasija por su código.
--   2) importar_saldos_iniciales(filas, fecha, probar): cada lote (por código o
--      nombre) se crea con su composición y entra con un movimiento
--      'saldo_inicial' confirmado. Los controles son los de siempre: capacidad,
--      vasija operativa, un lote por vasija y nunca dos dueños juntos.
--   Todo o nada: si una fila falla no se importa nada, y el error dice la fila.
--   probar = true hace todo y lo deshace (sirve de vista previa con los controles
--   reales de la base).
-- Aditiva.
-- =====================================================================

-- El código de un lote no se cambia a mano; la importación (fase 0) puede fijar el
-- código que la bodega ya usaba (authenticated no tiene permiso sobre la columna).
create or replace function antes_lote_vino() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.codigo is null or btrim(new.codigo) = '' then
      new.codigo := 'L' || to_char(current_date, 'YY') || '-' || lpad(nextval('lotes_vino_nro')::text, 4, '0');
    end if;
    new.genealogia_id := coalesce(new.genealogia_id, new.id);
  else
    if coalesce(current_setting('bodega.importando', true), '') <> 'si' then new.codigo := old.codigo; end if;
    new.tipo := old.tipo; new.genealogia_id := old.genealogia_id;
    new.lote_padre_id := old.lote_padre_id; new.propietario_id := old.propietario_id;
    new.regimen := old.regimen; new.creado_por := old.creado_por; new.created_at := old.created_at;
  end if;
  new.codigo := upper(btrim(new.codigo));
  new.nombre := nullif(btrim(new.nombre), '');
  return new;
end $$;
revoke execute on function antes_lote_vino() from public, anon, authenticated;

-- "Malbec 2025 85; Cabernet Sauvignon 2025 15" → [{varietal, anada, pct}]
-- Un solo varietal sin % = 100.
create or replace function parsear_composicion(p text)
returns jsonb language plpgsql immutable set search_path = public as $$
declare seg text; m text[]; r jsonb := '[]'::jsonb; n int;
begin
  if coalesce(btrim(p), '') = '' then return r; end if;
  n := array_length(regexp_split_to_array(btrim(p), '\s*[;/+]\s*'), 1);
  foreach seg in array regexp_split_to_array(btrim(p), '\s*[;/+]\s*') loop
    seg := btrim(seg);
    if seg = '' then continue; end if;
    -- varietal [año] [pct[%]]
    m := regexp_match(seg, '^(.*?)(?:\s+((?:19|20)\d{2}))?(?:\s+(\d+(?:[.,]\d+)?)\s*%?)?$');
    if m is null or btrim(m[1]) = '' then
      raise exception 'No entiendo la composición "%"', seg;
    end if;
    if m[3] is null and n > 1 then
      raise exception 'En "%" falta el porcentaje (con más de un varietal hay que indicarlo)', seg;
    end if;
    r := r || jsonb_build_array(jsonb_build_object(
      'varietal', btrim(m[1]),
      'anada', m[2],
      'pct', coalesce(replace(m[3], ',', '.'), '100')));
  end loop;
  return r;
end $$;

-- ---------------------------------------------------------------------
-- Vasijas
--   fila: {establecimiento, sector, codigo, tipo, capacidad_l, material,
--          revestimiento, control_temperatura, grupo, tonelero, roble_origen,
--          tostado, anio, usos, notas}
-- ---------------------------------------------------------------------
create or replace function importar_vasijas(p_filas jsonb, p_probar boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  f jsonb; i int := 0; v_est uuid; v_sec uuid; v_id uuid; v_tipo text; v_cap numeric;
  n_est int := 0; n_sec int := 0; n_nuevas int := 0; n_act int := 0; v_res jsonb;
  si text[] := array['si','sí','s','x','1','true','verdadero'];
begin
  if not es_enologo() then raise exception 'Solo el enólogo importa vasijas'; end if;
  if jsonb_typeof(p_filas) is distinct from 'array' or jsonb_array_length(p_filas) = 0 then
    raise exception 'La planilla está vacía';
  end if;
  if jsonb_array_length(p_filas) > 2000 then raise exception 'Máximo 2000 filas por vez'; end if;

  begin
    for f in select * from jsonb_array_elements(p_filas) loop
      i := i + 1;
      if coalesce(btrim(f->>'codigo'), '') = '' then raise exception 'Fila %: falta el código de la vasija', i; end if;
      if coalesce(btrim(f->>'establecimiento'), '') = '' then raise exception 'Fila %: falta el establecimiento', i; end if;
      if coalesce(btrim(f->>'sector'), '') = '' then raise exception 'Fila %: falta el sector', i; end if;
      v_tipo := lower(btrim(coalesce(nullif(f->>'tipo', ''), 'tanque')));
      v_tipo := case v_tipo when 'piletas' then 'pileta' when 'tanques' then 'tanque' when 'barricas' then 'barrica'
                            when 'huevos' then 'huevo' when 'bins' then 'bin' when 'cisternas' then 'cisterna' else v_tipo end;
      if v_tipo not in ('pileta','tanque','barrica','huevo','bin','cisterna','otro') then
        raise exception 'Fila %: tipo "%" no válido (pileta, tanque, barrica, huevo, bin, cisterna u otro)', i, f->>'tipo';
      end if;
      begin
        v_cap := replace(replace(btrim(f->>'capacidad_l'), '.', ''), ',', '.')::numeric;
      exception when others then
        raise exception 'Fila %: capacidad "%" no es un número', i, f->>'capacidad_l';
      end;
      if v_cap is null or v_cap <= 0 then raise exception 'Fila %: falta la capacidad en litros', i; end if;

      select id into v_est from establecimientos where lower(btrim(nombre)) = lower(btrim(f->>'establecimiento'));
      if not found then
        insert into establecimientos (nombre) values (btrim(f->>'establecimiento')) returning id into v_est;
        n_est := n_est + 1;
      end if;
      select id into v_sec from sectores where establecimiento_id = v_est and lower(btrim(nombre)) = lower(btrim(f->>'sector'));
      if not found then
        insert into sectores (establecimiento_id, nombre, orden)
        values (v_est, btrim(f->>'sector'), (select count(*) + 1 from sectores where establecimiento_id = v_est))
        returning id into v_sec;
        n_sec := n_sec + 1;
      end if;

      select id into v_id from vasijas where lower(btrim(codigo)) = lower(btrim(f->>'codigo'));
      if found then
        update vasijas set sector_id = v_sec, tipo = v_tipo, capacidad_l = v_cap,
               material = coalesce(nullif(btrim(f->>'material'), ''), material),
               revestimiento = coalesce(nullif(btrim(f->>'revestimiento'), ''), revestimiento),
               control_temperatura = case when nullif(btrim(f->>'control_temperatura'), '') is null then control_temperatura
                                          else lower(btrim(f->>'control_temperatura')) = any(si) end,
               grupo = coalesce(nullif(btrim(f->>'grupo'), ''), grupo),
               tonelero = coalesce(nullif(btrim(f->>'tonelero'), ''), tonelero),
               roble_origen = coalesce(nullif(btrim(f->>'roble_origen'), ''), roble_origen),
               tostado = coalesce(nullif(btrim(f->>'tostado'), ''), tostado),
               anio = coalesce(nullif(btrim(f->>'anio'), '')::int, anio),
               usos = coalesce(nullif(btrim(f->>'usos'), '')::int, usos),
               notas = coalesce(nullif(btrim(f->>'notas'), ''), notas),
               activo = true
         where id = v_id;
        n_act := n_act + 1;
      else
        insert into vasijas (codigo, sector_id, tipo, capacidad_l, material, revestimiento, control_temperatura,
                             grupo, tonelero, roble_origen, tostado, anio, usos, notas, orden)
        values (f->>'codigo', v_sec, v_tipo, v_cap, nullif(btrim(f->>'material'), ''), nullif(btrim(f->>'revestimiento'), ''),
                coalesce(lower(btrim(f->>'control_temperatura')) = any(si), false),
                nullif(btrim(f->>'grupo'), ''), nullif(btrim(f->>'tonelero'), ''), nullif(btrim(f->>'roble_origen'), ''),
                nullif(btrim(f->>'tostado'), ''), nullif(btrim(f->>'anio'), '')::int, coalesce(nullif(btrim(f->>'usos'), '')::int, 0),
                nullif(btrim(f->>'notas'), ''), i);
        n_nuevas := n_nuevas + 1;
      end if;
    end loop;

    v_res := jsonb_build_object('filas', i, 'establecimientos_nuevos', n_est, 'sectores_nuevos', n_sec,
                                'vasijas_nuevas', n_nuevas, 'vasijas_actualizadas', n_act, 'probado', p_probar);
    if p_probar then raise exception using errcode = 'P0B01', message = v_res::text; end if;
  exception when sqlstate 'P0B01' then
    return sqlerrm::jsonb;
  when others then
    if sqlerrm like 'Fila %' then raise; end if;
    raise exception 'Fila %: %', i, sqlerrm;
  end;
  return v_res;
end $$;

-- ---------------------------------------------------------------------
-- Saldos iniciales (el vino que ya está en la bodega)
--   fila: {vasija, lote (código propio, opcional), nombre, composicion, litros,
--          color, estado, regimen, dueno, tipificacion, notas}
--   Las filas con el mismo lote (código, o si no nombre) son un solo lote
--   repartido en varias vasijas.
-- ---------------------------------------------------------------------
create or replace function importar_saldos_iniciales(p_filas jsonb, p_fecha date default current_date, p_probar boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  f jsonb; i int := 0; v_clave text; v_vas uuid; v_litros numeric; v_dueno uuid; v_reg text; v_col text; v_est text;
  g record; v_items jsonb; v_res jsonb; n_lotes int := 0; v_total numeric := 0; v_mov jsonb; v_comp jsonb;
begin
  if not es_enologo() then raise exception 'Solo el enólogo carga saldos iniciales'; end if;
  if jsonb_typeof(p_filas) is distinct from 'array' or jsonb_array_length(p_filas) = 0 then
    raise exception 'La planilla está vacía';
  end if;
  if jsonb_array_length(p_filas) > 2000 then raise exception 'Máximo 2000 filas por vez'; end if;
  if p_fecha > current_date then raise exception 'La fecha del saldo inicial no puede ser futura'; end if;

  if to_regclass('pg_temp._imp_saldos') is null then
  create temp table _imp_saldos (
    fila int, clave text, codigo text, nombre text, vasija_id uuid, litros numeric, composicion jsonb,
    color text, estado text, regimen text, dueno uuid, tipificacion text, notas text
  ) on commit drop;
  end if;
  delete from _imp_saldos;

  begin
    -- 1) validar y normalizar cada fila
    for f in select * from jsonb_array_elements(p_filas) loop
      i := i + 1;
      v_clave := lower(btrim(coalesce(nullif(btrim(f->>'lote'), ''), nullif(btrim(f->>'nombre'), ''), '')));
      if v_clave = '' then raise exception 'Fila %: indicá el lote (código) o el nombre del vino', i; end if;
      select id into v_vas from vasijas where lower(btrim(codigo)) = lower(btrim(f->>'vasija')) and activo;
      if not found then raise exception 'Fila %: la vasija "%" no existe (importá primero las vasijas)', i, f->>'vasija'; end if;
      begin
        v_litros := replace(replace(btrim(f->>'litros'), '.', ''), ',', '.')::numeric;
      exception when others then
        raise exception 'Fila %: litros "%" no es un número', i, f->>'litros';
      end;
      if v_litros is null or v_litros <= 0 then raise exception 'Fila %: faltan los litros', i; end if;

      v_reg := lower(btrim(coalesce(nullif(f->>'regimen', ''), case when nullif(btrim(f->>'dueno'), '') is not null then 'terceros' else 'propio' end)));
      v_reg := case v_reg when 'tercero' then 'terceros' when 'de terceros' then 'terceros' when 'propia' then 'propio' else v_reg end;
      if v_reg not in ('propio','compra','terceros','granel') then
        raise exception 'Fila %: régimen "%" no válido (propio, compra, terceros, granel)', i, f->>'regimen';
      end if;
      v_dueno := null;
      if v_reg = 'terceros' then
        if coalesce(btrim(f->>'dueno'), '') = '' then raise exception 'Fila %: el vino de terceros necesita el dueño', i; end if;
        select id into v_dueno from proveedores where lower(btrim(razon_social)) = lower(btrim(f->>'dueno'));
        if not found then
          raise exception 'Fila %: el dueño "%" no está cargado en Proveedores (pedile al administrador que lo cree)', i, f->>'dueno';
        end if;
      elsif nullif(btrim(f->>'dueno'), '') is not null then
        raise exception 'Fila %: si tiene dueño, el régimen es "terceros"', i;
      end if;
      v_col := nullif(lower(btrim(f->>'color')), '');
      if v_col is not null and v_col not in ('tinto','blanco','rosado','naranjo') then
        raise exception 'Fila %: color "%" no válido (tinto, blanco, rosado, naranjo)', i, f->>'color';
      end if;
      v_est := coalesce(nullif(lower(replace(btrim(f->>'estado'), ' ', '_')), ''), 'vino_nuevo');
      v_est := case v_est when 'en_fermentación' then 'en_fermentacion' when 'crianza' then 'en_crianza' when 'nuevo' then 'vino_nuevo' else v_est end;
      if v_est not in ('mosto','en_fermentacion','vino_nuevo','en_crianza','estabilizado','listo') then
        raise exception 'Fila %: estado "%" no válido', i, f->>'estado';
      end if;
      begin
        v_comp := parsear_composicion(f->>'composicion');
      exception when others then
        raise exception 'Fila %: %', i, sqlerrm;
      end;

      insert into _imp_saldos values (i, v_clave, nullif(btrim(f->>'lote'), ''), nullif(btrim(f->>'nombre'), ''), v_vas, v_litros,
        v_comp, v_col, v_est, v_reg, v_dueno, nullif(btrim(f->>'tipificacion'), ''), nullif(btrim(f->>'notas'), ''));
    end loop;

    -- 2) un mismo lote en varias filas tiene que coincidir en lo que lo define
    for g in
      select clave, min(fila) as fila from _imp_saldos group by clave
      having count(distinct coalesce(dueno::text, '')) > 1 or count(distinct regimen) > 1
          or count(distinct coalesce(composicion::text, '')) filter (where composicion <> '[]'::jsonb) > 1
    loop
      raise exception 'Fila %: el lote "%" aparece en varias filas con distinto dueño, régimen o composición', g.fila, g.clave;
    end loop;
    for g in select clave, min(fila) as fila, count(*) as n from _imp_saldos group by clave, vasija_id having count(*) > 1 loop
      raise exception 'Fila %: el lote "%" aparece dos veces en la misma vasija (sumá los litros en una fila)', g.fila, g.clave;
    end loop;

    -- 3) que no esté ya cargado
    for g in
      select s.clave, min(s.fila) as fila from _imp_saldos s
      where exists (select 1 from lotes_vino l where lower(l.codigo) = lower(coalesce(s.codigo, '#'))
                                                 or (s.codigo is null and lower(l.nombre) = s.clave))
      group by s.clave
    loop
      raise exception 'Fila %: ya existe un lote "%" (¿ya importaste esta planilla?)', g.fila, g.clave;
    end loop;

    -- 4) un movimiento de saldo inicial por lote (confirmado, con todos los controles)
    for g in
      select clave, min(fila) as fila,
             (array_agg(codigo) filter (where codigo is not null))[1] as codigo,
             (array_agg(nombre) filter (where nombre is not null))[1] as nombre,
             (array_agg(composicion order by fila) filter (where composicion <> '[]'::jsonb))[1] as composicion,
             (array_agg(color) filter (where color is not null))[1] as color,
             min(estado) as estado, min(regimen) as regimen, (array_agg(dueno))[1] as dueno,
             (array_agg(tipificacion) filter (where tipificacion is not null))[1] as tipificacion,
             string_agg(distinct notas, ' · ') as notas,
             jsonb_agg(jsonb_build_object('lote', 'nuevo', 'vasija_id', vasija_id, 'litros', litros) order by fila) as items,
             sum(litros) as litros
      from _imp_saldos group by clave order by min(fila)
    loop
      begin
        v_mov := registrar_movimiento_vino(jsonb_build_object(
          'tipo', 'saldo_inicial', 'fecha_efecto', p_fecha, 'notas', g.notas,
          'motivo', 'Importación inicial',
          'nuevo_lote', jsonb_build_object('nombre', g.nombre, 'regimen', g.regimen, 'propietario_id', g.dueno,
                                           'color', g.color, 'estado', g.estado, 'tipificacion', g.tipificacion,
                                           'composicion', coalesce(g.composicion, '[]'::jsonb)),
          'items', g.items), true);
      exception when others then
        raise exception 'Fila %: %', g.fila, sqlerrm;
      end;
      if g.codigo is not null then
        -- código propio de la bodega: el trigger lo deja cambiar solo durante la importación
        perform set_config('bodega.importando', 'si', true);
        update lotes_vino set codigo = upper(btrim(g.codigo)) where id = (v_mov->>'lote_id')::uuid;
        perform set_config('bodega.importando', '', true);
      end if;
      n_lotes := n_lotes + 1;
      v_total := v_total + g.litros;
    end loop;

    v_res := jsonb_build_object('filas', i, 'lotes', n_lotes, 'litros', v_total, 'probado', p_probar);
    if p_probar then raise exception using errcode = 'P0B01', message = v_res::text; end if;
  exception when sqlstate 'P0B01' then
    return sqlerrm::jsonb;
  when others then
    if sqlerrm like 'Fila %' then raise; end if;
    raise exception 'Fila %: %', i, sqlerrm;
  end;
  return v_res;
end $$;

revoke execute on function parsear_composicion(text), importar_vasijas(jsonb, boolean),
  importar_saldos_iniciales(jsonb, date, boolean) from public, anon, authenticated;
grant execute on function importar_vasijas(jsonb, boolean), importar_saldos_iniciales(jsonb, date, boolean) to authenticated;
