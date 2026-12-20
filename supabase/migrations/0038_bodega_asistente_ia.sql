-- =====================================================================
-- 0038 · Bodega: asistente con IA por lote (capa 2)
--   El enólogo le pide al asistente una lectura del lote: el servidor arma
--   un resumen del lote (análisis, catas, SO₂, recomendaciones de la capa 1,
--   movimientos recientes; sin nombres de personas ni precios), lo manda a
--   la API de Claude y guarda pregunta, contexto enviado y respuesta.
--   El asistente orienta: decide el enólogo (marca si le sirvió y crea las
--   órdenes de trabajo que quiera).
--   Tope diario de consultas para controlar el gasto (`config_ia_bodega`).
-- Aditiva.
-- =====================================================================

create table if not exists config_ia_bodega (
  id               boolean primary key default true check (id),
  activo           boolean not null default true,
  consultas_por_dia int not null default 30 check (consultas_por_dia between 0 and 500),
  updated_at       timestamptz not null default now()
);
insert into config_ia_bodega (id) values (true) on conflict do nothing;

create table if not exists consultas_ia_bodega (
  id              uuid primary key default gen_random_uuid(),
  numero          bigint generated always as identity,
  lote_id         uuid not null references lotes_vino(id) on delete cascade,
  pregunta        text,
  contexto        jsonb not null,               -- exactamente lo que se envió
  modelo          text,
  version_prompt  text,
  estado          text not null default 'en_curso' check (estado in ('en_curso','lista','error')),
  respuesta       jsonb,
  error           text,
  tokens_entrada  int,
  tokens_salida   int,
  decision        text not null default 'pendiente' check (decision in ('pendiente','util','no_util')),
  nota_decision   text,
  decidida_por    uuid references perfiles(id),
  pedido_por      uuid references perfiles(id) default auth.uid(),
  created_at      timestamptz not null default now(),
  terminada_en    timestamptz
);
create index if not exists consultas_ia_lote on consultas_ia_bodega (lote_id, created_at desc);

create or replace function antes_consulta_ia() returns trigger
language plpgsql set search_path = public as $$
declare c config_ia_bodega; n int;
begin
  new.pregunta := nullif(btrim(new.pregunta), '');
  new.nota_decision := nullif(btrim(new.nota_decision), '');
  if tg_op = 'INSERT' then
    select * into c from config_ia_bodega where id;
    if not coalesce(c.activo, false) then
      raise exception 'El asistente está desactivado' using errcode = 'P0B38';
    end if;
    select count(*) into n from consultas_ia_bodega where created_at > now() - interval '24 hours';
    if n >= c.consultas_por_dia then
      raise exception 'Se llegó al tope de % consultas en 24 horas', c.consultas_por_dia using errcode = 'P0B38';
    end if;
    new.pedido_por := auth.uid(); new.estado := 'en_curso'; new.respuesta := null; new.error := null;
    new.decision := 'pendiente'; new.decidida_por := null; new.created_at := now(); new.terminada_en := null;
    return new;
  end if;
  -- Lo enviado no se cambia; el resultado lo completa solo quien la pidió y una sola vez.
  new.lote_id := old.lote_id; new.pregunta := old.pregunta; new.contexto := old.contexto;
  new.pedido_por := old.pedido_por; new.created_at := old.created_at;
  if old.estado <> 'en_curso' or old.pedido_por is distinct from auth.uid() then
    new.estado := old.estado; new.respuesta := old.respuesta; new.error := old.error;
    new.modelo := old.modelo; new.version_prompt := old.version_prompt;
    new.tokens_entrada := old.tokens_entrada; new.tokens_salida := old.tokens_salida; new.terminada_en := old.terminada_en;
  elsif new.estado <> 'en_curso' then
    new.terminada_en := now();
  end if;
  if new.decision is distinct from old.decision or new.nota_decision is distinct from old.nota_decision then
    if new.estado <> 'lista' then raise exception 'La consulta no tiene respuesta' using errcode = 'P0B38'; end if;
    new.decidida_por := auth.uid();
  else
    new.decidida_por := old.decidida_por;
  end if;
  return new;
end $$;
revoke execute on function antes_consulta_ia() from public, anon, authenticated;
drop trigger if exists antes_consulta_ia on consultas_ia_bodega;
create trigger antes_consulta_ia before insert or update on consultas_ia_bodega
  for each row execute function antes_consulta_ia();

alter table config_ia_bodega enable row level security;
create policy lee on config_ia_bodega for select to authenticated using (ve_bodega());
create policy admin on config_ia_bodega for update to authenticated using (es_admin()) with check (es_admin());
revoke all on config_ia_bodega from anon, authenticated;
grant select on config_ia_bodega to authenticated;
grant update (activo, consultas_por_dia) on config_ia_bodega to authenticated;

alter table consultas_ia_bodega enable row level security;
create policy lee on consultas_ia_bodega for select to authenticated using (ve_bodega());
create policy alta on consultas_ia_bodega for insert to authenticated with check (es_enologo());
create policy edita on consultas_ia_bodega for update to authenticated using (es_enologo()) with check (es_enologo());
create policy borra on consultas_ia_bodega for delete to authenticated using (es_admin());
revoke all on consultas_ia_bodega from anon, authenticated;
grant select, delete on consultas_ia_bodega to authenticated;
grant insert (lote_id, pregunta, contexto),
  update (estado, respuesta, error, modelo, version_prompt, tokens_entrada, tokens_salida, decision, nota_decision)
  on consultas_ia_bodega to authenticated;

create or replace view v_consultas_ia_bodega with (security_invoker = on) as
select c.id, c.numero, c.lote_id, l.codigo as lote_codigo, l.nombre as lote_nombre, c.pregunta, c.modelo, c.version_prompt,
       c.estado, c.respuesta, c.error, c.tokens_entrada, c.tokens_salida, c.decision, c.nota_decision,
       nombre_perfil(c.decidida_por) as decidida_por_nombre, c.pedido_por, nombre_perfil(c.pedido_por) as pedido_por_nombre,
       c.created_at, c.terminada_en
from consultas_ia_bodega c
join lotes_vino l on l.id = c.lote_id;
grant select on v_consultas_ia_bodega to authenticated;
revoke all on v_consultas_ia_bodega from anon;
