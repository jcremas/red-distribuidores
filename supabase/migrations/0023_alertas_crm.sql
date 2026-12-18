-- =====================================================================
-- 0023 · Tareas del CRM en las alertas del panel
-- v_alertas suma las tareas pendientes del CRM vencidas o de hoy del usuario (o sin responsable),
-- solo para internos. Agrega la columna `enlace` al final (null en el resto de las alertas).
-- =====================================================================

create or replace view v_alertas with (security_invoker = on) as
select base.*, null::text as enlace from (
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
where sa.estado = 'nueva' and es_interno()
) base
union all
select 'crm_tarea', case when a.fecha < current_date then 'alta' else 'media' end, null::uuid, null::text,
       'CRM · ' || initcap(replace(a.tipo::text, '_', ' ')) || ' con ' || c.nombre ||
       coalesce(' (' || ct.nombre || ')', '') || ': ' || a.descripcion ||
       case when a.fecha < current_date then ' — vencida el ' || to_char(a.fecha, 'DD/MM') else ' — hoy' end,
       '/crm/cuentas/' || c.id
from crm_actividades a
join crm_cuentas c on c.id = a.cuenta_id
left join crm_contactos ct on ct.id = a.contacto_id
where a.pendiente and a.fecha <= current_date
  and (a.responsable_id = auth.uid() or a.responsable_id is null)
  and es_interno();
