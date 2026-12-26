-- 0059: la base trabaja con la hora de Argentina.
-- Hasta acá la zona horaria era UTC: entre las 21 y las 24 h de Argentina, current_date ya era el día
-- siguiente (facturas, pagos, pedidos, movimientos y vencimientos quedaban con la fecha de mañana, y
-- «vencido» / «vence hoy» se adelantaban un día). Cuando se aplicó no había movimientos cargados en
-- cc_movimientos, pagos, ventas ni pedidos, así que ningún dato quedó con la fecha corrida.
-- Solo cambia la configuración: los timestamptz guardados no cambian (son un instante); cambian
-- current_date, now()::date y los date_trunc sobre timestamptz, que pasan a tomar el día argentino.
-- Las conexiones nuevas la toman sola; las ya abiertas del pool se renuevan solas.
-- Para volver atrás: alter database <base> reset timezone.

do $$
begin
  execute format('alter database %I set timezone to %L', current_database(), 'America/Argentina/Buenos_Aires');
end $$;

set timezone to 'America/Argentina/Buenos_Aires';
