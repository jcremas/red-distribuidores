-- =====================================================================
-- 0014 · Portal de clientes, etapa 4: apoyo comercial y material descargable
-- · solicitudes_apoyo: clientes de la red, distribuidores y revendedores directos piden
--   degustaciones, material POP, capacitación, fichas técnicas, muestras u otro.
--   La bodega las atiende (en curso → resuelta | rechazada con respuesta) y puede
--   registrar lo que costó como gasto comercial del distribuidor (impacta en el ROI).
--   Las notas internas van en otra tabla que solo leen los internos.
-- · recursos: material descargable (fichas, fotos, logos, presentaciones), general o
--   por producto, en el bucket privado "recursos" de Storage (URLs firmadas) o como link.
--   Visibles para todo el portal o solo para distribuidores.
-- Aditiva y compatible con la versión anterior de la app.
-- =====================================================================

do $$ begin
  create type tipo_apoyo as enum ('degustacion','material_pop','capacitacion','fichas_tecnicas','muestras','otro');
exception when duplicate_object then null; end $$;
do $$ begin
  create type estado_apoyo as enum ('nueva','en_curso','resuelta','rechazada');
exception when duplicate_object then null; end $$;
do $$ begin
  create type tipo_recurso as enum ('ficha_tecnica','foto','logo','presentacion','video','otro');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- Solicitudes de apoyo comercial
-- ---------------------------------------------------------------------
create table if not exists solicitudes_apoyo (
  id              uuid primary key default gen_random_uuid(),
  numero          int generated always as identity unique,
  distribuidor_id uuid not null references distribuidores(id),
  cliente_id      uuid references clientes(id),       -- el cliente que la pide, o para quién la pide el distribuidor
  solicitado_por  text not null default 'bodega' check (solicitado_por in ('cliente','distribuidor','bodega')),
  tipo            tipo_apoyo not null,
  descripcion     text not null,
  fecha_deseada   date,
  estado          estado_apoyo not null default 'nueva',
  responsable_id  uuid references perfiles(id) on delete set null,
  respuesta       text,                                 -- la ve quien la pidió
  gasto_id        uuid references gastos_comerciales(id) on delete set null,
  resuelto_en     timestamptz,
  creado_por      uuid default auth.uid(),
  created_at      timestamptz not null default now()
);
create index if not exists solicitudes_apoyo_dist_idx on solicitudes_apoyo (distribuidor_id, estado);
create index if not exists solicitudes_apoyo_cliente_idx on solicitudes_apoyo (cliente_id);
create index if not exists solicitudes_apoyo_resp_idx on solicitudes_apoyo (responsable_id);
create index if not exists solicitudes_apoyo_gasto_idx on solicitudes_apoyo (gasto_id);

-- Notas internas de la bodega (no las ven ni el cliente ni el distribuidor)
create table if not exists solicitudes_apoyo_notas (
  solicitud_id uuid primary key references solicitudes_apoyo(id) on delete cascade,
  notas        text,
  updated_at   timestamptz not null default now()
);

-- Quién pide y para quién: lo completa la base según el usuario (nadie elige otro distribuidor o cliente)
create or replace function antes_solicitud_apoyo() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_cli uuid := mi_cliente(); v_dist uuid := mi_distribuidor(); v_dist_cli uuid;
begin
  if nullif(trim(coalesce(new.descripcion, '')), '') is null then raise exception 'Contá qué necesitás'; end if;
  if tg_op = 'INSERT' then
    new.creado_por := auth.uid();
    if v_cli is not null then
      new.cliente_id := v_cli;
      select distribuidor_id into new.distribuidor_id from clientes where id = v_cli;
      new.solicitado_por := 'cliente';
    elsif v_dist is not null then
      new.distribuidor_id := v_dist;
      new.solicitado_por := 'distribuidor';
    else
      new.solicitado_por := 'bodega';
    end if;
    if new.cliente_id is not null then
      select distribuidor_id into v_dist_cli from clientes where id = new.cliente_id;
      if v_dist_cli is distinct from new.distribuidor_id then
        if v_dist is null and v_cli is null then new.distribuidor_id := v_dist_cli;
        else raise exception 'El cliente elegido no es de ese distribuidor';
        end if;
      end if;
    end if;
    if not es_interno() then
      new.estado := 'nueva'; new.responsable_id := null; new.respuesta := null; new.gasto_id := null; new.resuelto_en := null;
    end if;
  end if;
  if new.estado in ('resuelta','rechazada') and (tg_op = 'INSERT' or old.estado not in ('resuelta','rechazada')) then
    new.resuelto_en := now();
  elsif new.estado in ('nueva','en_curso') then
    new.resuelto_en := null;
  end if;
  if new.estado = 'rechazada' and nullif(trim(coalesce(new.respuesta, '')), '') is null then
    raise exception 'Para rechazar, escribí la respuesta con el motivo';
  end if;
  return new;
end $$;
drop trigger if exists t_antes_solicitud_apoyo on solicitudes_apoyo;
create trigger t_antes_solicitud_apoyo before insert or update on solicitudes_apoyo
  for each row execute function antes_solicitud_apoyo();

-- Registra lo que costó atender la solicitud como gasto comercial del distribuidor (entra en el ROI)
create or replace function registrar_gasto_apoyo(p_solicitud uuid, p_importe numeric, p_fecha date default current_date, p_descripcion text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare s solicitudes_apoyo%rowtype; v_gasto uuid;
begin
  if not es_interno() then raise exception 'Solo la bodega registra gastos comerciales'; end if;
  select * into s from solicitudes_apoyo where id = p_solicitud for update;
  if not found then raise exception 'Solicitud inexistente'; end if;
  if s.gasto_id is not null then raise exception 'La solicitud ya tiene un gasto registrado'; end if;
  if coalesce(p_importe, 0) <= 0 then raise exception 'El importe tiene que ser mayor que cero'; end if;
  insert into gastos_comerciales (distribuidor_id, fecha, categoria, descripcion, importe)
  values (s.distribuidor_id, coalesce(p_fecha, current_date),
          case s.tipo when 'degustacion' then 'degustacion' when 'material_pop' then 'material_pop'
                      when 'muestras' then 'muestras' when 'capacitacion' then 'evento' else 'otro' end,
          coalesce(nullif(trim(p_descripcion), ''), 'Apoyo comercial #' || s.numero || ': ' || left(s.descripcion, 120)),
          p_importe)
  returning id into v_gasto;
  update solicitudes_apoyo set gasto_id = v_gasto where id = p_solicitud;
  return v_gasto;
end $$;

alter table solicitudes_apoyo enable row level security;
alter table solicitudes_apoyo_notas enable row level security;
create policy interno_todo on solicitudes_apoyo for all to authenticated using (es_interno()) with check (es_interno());
create policy dist_lee  on solicitudes_apoyo for select to authenticated using (distribuidor_id = mi_distribuidor());
create policy dist_crea on solicitudes_apoyo for insert to authenticated with check (distribuidor_id = mi_distribuidor());
create policy cli_lee   on solicitudes_apoyo for select to authenticated using (cliente_id = mi_cliente() and solicitado_por = 'cliente');
create policy cli_crea  on solicitudes_apoyo for insert to authenticated with check (cliente_id = mi_cliente() and solicitado_por = 'cliente');
create policy interno_todo on solicitudes_apoyo_notas for all to authenticated using (es_interno()) with check (es_interno());
revoke all on solicitudes_apoyo, solicitudes_apoyo_notas from anon;
grant select, insert, update, delete on solicitudes_apoyo, solicitudes_apoyo_notas to authenticated;

-- ---------------------------------------------------------------------
-- Material descargable
-- ---------------------------------------------------------------------
create table if not exists recursos (
  id             uuid primary key default gen_random_uuid(),
  titulo         text not null,
  descripcion    text,
  tipo           tipo_recurso not null default 'otro',
  producto_id    uuid references productos(id) on delete set null,   -- null = material general
  archivo        text unique,                                        -- ruta en el bucket "recursos"
  nombre_archivo text,
  tamano         bigint,
  url            text,                                               -- o un link externo (Drive, YouTube…)
  visible_para   text not null default 'todos' check (visible_para in ('todos','distribuidores')),
  activo         boolean not null default true,
  creado_por     uuid default auth.uid(),
  created_at     timestamptz not null default now(),
  check (archivo is not null or url is not null),
  check (url is null or url ~* '^https?://')
);
create index if not exists recursos_producto_idx on recursos (producto_id);

alter table recursos enable row level security;
create policy interno_todo on recursos for all to authenticated using (es_interno()) with check (es_interno());
-- portal: "todos" lo ven distribuidores, revendedores directos y clientes; "distribuidores" solo ellos
create policy portal_lee on recursos for select to authenticated
  using (activo and ((visible_para = 'todos' and (mi_distribuidor() is not null or mi_cliente() is not null))
                     or (visible_para = 'distribuidores' and mi_distribuidor() is not null)));
revoke all on recursos from anon;
grant select, insert, update, delete on recursos to authenticated;

-- Bucket privado y permisos de Storage: leer un archivo exige poder ver su recurso (RLS de recursos);
-- subir y borrar, solo internos. (En la base de pruebas local no hay Storage: se saltea.)
do $$
begin
  if to_regclass('storage.objects') is not null then
    insert into storage.buckets (id, name, public, file_size_limit)
    values ('recursos', 'recursos', false, 52428800)
    on conflict (id) do nothing;
    execute 'drop policy if exists recursos_lee on storage.objects';
    execute 'drop policy if exists recursos_sube on storage.objects';
    execute 'drop policy if exists recursos_cambia on storage.objects';
    execute 'drop policy if exists recursos_borra on storage.objects';
    execute $p$create policy recursos_lee on storage.objects for select to authenticated
      using (bucket_id = 'recursos' and (public.es_interno() or exists (select 1 from public.recursos r where r.archivo = storage.objects.name)))$p$;
    execute $p$create policy recursos_sube on storage.objects for insert to authenticated
      with check (bucket_id = 'recursos' and public.es_interno())$p$;
    execute $p$create policy recursos_cambia on storage.objects for update to authenticated
      using (bucket_id = 'recursos' and public.es_interno()) with check (bucket_id = 'recursos' and public.es_interno())$p$;
    execute $p$create policy recursos_borra on storage.objects for delete to authenticated
      using (bucket_id = 'recursos' and public.es_interno())$p$;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Alertas: solicitudes de apoyo nuevas (solo para la bodega)
-- ---------------------------------------------------------------------
create or replace view v_alertas with (security_invoker = on) as
select 'deuda_vencida'::text as tipo, 'alta'::text as severidad, s.distribuidor_id, s.distribuidor,
       'Deuda vencida de ' || fmt_ars(s.vencido) as mensaje
from v_saldos s where s.vencido > 0
union all
select 'limite_excedido', 'alta', s.distribuidor_id, s.distribuidor,
       'Saldo ' || fmt_ars(s.saldo) || ' supera el límite de crédito de ' || fmt_ars(s.limite_credito)
from v_saldos s where s.limite_credito > 0 and s.saldo > s.limite_credito
union all
select 'pago_por_confirmar', 'media', s.distribuidor_id, s.distribuidor,
       'Pagos informados por confirmar: ' || fmt_ars(s.pagos_por_confirmar)
from v_saldos s where s.pagos_por_confirmar > 0
union all
select 'stock_bajo', 'media', sd.distribuidor_id, sd.distribuidor,
       sd.producto || ': ' || sd.total || ' u. (cobertura ' || sd.dias_cobertura || ' días)'
from v_stock_detalle sd where sd.dias_cobertura is not null and sd.dias_cobertura < sd.cobertura_objetivo_dias / 2
union all
select 'pedido_solicitado', 'media', pe.distribuidor_id, d.razon_social,
       'Pedido #' || pe.numero || ' solicitado el ' || to_char(pe.fecha, 'DD/MM')
from pedidos pe join distribuidores d on d.id = pe.distribuidor_id where pe.estado = 'solicitado'
union all
select 'referido_sin_gestion', 'media', r.distribuidor_id, d.razon_social,
       'Referido "' || r.nombre || '" sin avance hace ' || (current_date - r.fecha_ultimo_estado::date) || ' días'
from referidos r join distribuidores d on d.id = r.distribuidor_id
where r.estado in ('nuevo','contactado') and r.fecha_ultimo_estado < now() - interval '7 days'
union all
select 'revision_pendiente', 'baja', x.distribuidor_id, d.razon_social, x.msg
from (select distribuidor_id, 'Conteo de stock del ' || to_char(fecha,'DD/MM') || ' por aprobar' as msg from conteos where estado = 'pendiente'
      union all
      select distribuidor_id, 'Devolución del ' || to_char(fecha,'DD/MM') || ' por aprobar' from devoluciones where estado = 'pendiente') x
join distribuidores d on d.id = x.distribuidor_id
union all
select 'conteo_vencido', 'baja', d.id, d.razon_social,
       'Sin conteo físico aprobado en los últimos 30 días'
from distribuidores d
where d.activo
  and exists (select 1 from movimientos_stock m where m.distribuidor_id = d.id)
  and not exists (select 1 from conteos c where c.distribuidor_id = d.id and c.estado = 'aprobado' and c.fecha >= current_date - 30)
union all
select 'campana_por_vencer', 'baja', null::uuid, null::text,
       'La campaña "' || nombre || '" vence el ' || to_char(hasta, 'DD/MM')
from campanas where activa and hasta between current_date and current_date + 7
union all
select 'pedido_cliente_sin_revisar', 'media', pc.distribuidor_id, d.razon_social,
       'Pedido de cliente #' || pc.numero || ' de ' || c.razon_social || ' sin revisar (enviado el ' || to_char(pc.enviado_en at time zone 'America/Argentina/Buenos_Aires', 'DD/MM') || ')'
from pedidos_cliente pc join clientes c on c.id = pc.cliente_id join distribuidores d on d.id = pc.distribuidor_id
where pc.estado = 'enviado'
union all
select 'pedido_cliente_sin_confirmar', case when pc.derivado_en < now() - interval '48 hours' then 'alta' else 'media' end,
       pc.distribuidor_id, d.razon_social,
       'Pedido de cliente #' || pc.numero || ' de ' || c.razon_social ||
       case when pc.derivado_en < now() - interval '48 hours' then ' derivado hace más de 48 h y sin confirmar' else ' derivado, por confirmar' end
from pedidos_cliente pc join clientes c on c.id = pc.cliente_id join distribuidores d on d.id = pc.distribuidor_id
where pc.estado = 'derivado'
union all
select 'apoyo_nuevo', 'media', sa.distribuidor_id, d.razon_social,
       'Solicitud de apoyo #' || sa.numero || ' (' || replace(sa.tipo::text, '_', ' ') || ')' ||
       coalesce(' de ' || c.razon_social, '') || ' sin atender'
from solicitudes_apoyo sa join distribuidores d on d.id = sa.distribuidor_id left join clientes c on c.id = sa.cliente_id
where sa.estado = 'nueva' and es_interno();

revoke execute on function antes_solicitud_apoyo() from anon, authenticated, public;
revoke execute on function registrar_gasto_apoyo(uuid, numeric, date, text) from anon, public;
grant execute on function registrar_gasto_apoyo(uuid, numeric, date, text) to authenticated;
