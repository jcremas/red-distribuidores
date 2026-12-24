---
name: migracion-svi
description: Migrá la interfaz del Sistema Vitivinícola Integral por etapas sin alterar procesos ni permisos. Usá esta skill para rediseñar pantallas, navegación, vasijas, gráficos animados, trasiegos y cortes, inicios, tarjetas, vistas Tablero/Lista, informes de Red/Bodega/Administración y el portal con carrito sin pagos, seguimiento por solicitante, alta de productos e imágenes originales. Consultá las referencias y verificá cada lote en PC y celular, claro/nocturno y con los roles reales.
---

# Migración SVI: del estilo anterior al 3.0, sin romper nada

Este skill acompaña a `ux-ui-svi` (cómo se ve) y a `navegacion-svi` (menús e
íconos). Acá está **cómo se migra**: el orden, las equivalencias, las pruebas y
lo que no se toca.

## Qué es intocable

Antes de cambiar una línea, leé `CLAUDE.md` del repositorio. De ahí salen las
reglas que mandan sobre cualquier cosa de este skill:

1. **Las reglas de negocio viven en Postgres.** Una migración visual no cambia
   `supabase/migrations/`, ni `app/(app)/acciones.ts`, ni los nombres de los
   campos de un formulario (`name=`), ni los `rpc` que se llaman. Si el diseño
   nuevo necesita un dato que no existe, parás y lo consultás con Javier.
2. **Roles.** El enólogo y el operario no ven plata. Cada pantalla migrada se
   prueba con los roles que la usan, no solo con admin.
3. **Una rama y un PR por lote de pantallas**, con versión subida en
   `package.json`, `npm run build` en verde y la URL de prueba de Vercel para
   que Javier la mire. Nunca se empuja a `main`.
4. **Sin dependencias nuevas sin permiso.** El repositorio no tiene
   framer-motion ni recharts: el movimiento es CSS (`svi-panel`,
   `svi-aparecer` y los `@keyframes` de gráficos) y los gráficos son SVG
   propios (`components/svi/graficos.tsx`, `components/Barras.tsx`). Si creés
   que una librería hace falta, preguntá.
5. **Nada destructivo en la base** sin confirmación escrita de Javier.

## Secuencia para cada lote

1. **Medí.** `node .claude/skills/migracion-svi/scripts/auditar-ui.mjs`
   muestra, archivo por archivo, cuántos colores quedan fuera de los tokens.
   La primera vez guardá la línea de base (ver
   [referencias/fases.md](referencias/fases.md)).
2. **Elegí el lote** según el orden de [referencias/fases.md](referencias/fases.md):
   primero los componentes compartidos, después las pantallas de uso diario.
   Un lote son de 3 a 8 archivos que se prueban juntos.
3. **Anotá lo que la pantalla hace hoy**, antes de tocarla, con la ficha de
   [referencias/verificacion.md](referencias/verificacion.md): formularios y sus
   campos, acciones, enlaces, parámetros de la URL, qué ve cada rol, exportar,
   imprimir. Esa lista es la que se vuelve a tildar al final.
4. **Cambiá la forma, no el contenido**, con las tablas de
   [referencias/equivalencias.md](referencias/equivalencias.md). Si la pantalla
   muestra vasijas, usá [referencias/vasijas.md](referencias/vasijas.md). Si
   muestra gráficos, seguí [referencias/graficos.md](referencias/graficos.md):
   las barras crecen hasta su valor y la línea se dibuja.
5. **Sumá fluidez solo si el lote lo pide**, con los patrones de
   [referencias/flujo.md](referencias/flujo.md). Migrar y agregar
   comportamiento van en PR separados: si algo falla, se sabe por qué.
6. **Verificá** con [referencias/verificacion.md](referencias/verificacion.md):
   build, auditoría comparada, la lista del paso 3, claro y nocturno, celular
   y PC, roles.
7. **Abrí el PR** con la tabla antes/después del auditor y lo que probaste y
   lo que no.

## Tienda: carrito, alta de productos e imagen original

Seguí [referencias/tienda-carrito-y-productos.md](referencias/tienda-carrito-y-productos.md): carrito como el del prototipo (botón con contador, panel «Tu pedido», «Revisá y confirmá»), sin pagos y generando el pedido por el circuito real; alta y edición de productos con vista previa; subida de la foto original sin modificarla, con versiones livianas para mostrar. Precio, stock y permisos los resuelve el servidor. Si faltan tablas, permisos o almacenamiento, proponé y esperá aprobación.

## Seguimiento gráfico de pedidos por solicitante

Seguí [referencias/seguimiento-pedidos.md](referencias/seguimiento-pedidos.md): aspecto de «Mis pedidos», configuración según circuito real de cliente final o distribuidor, permisos intactos y recorrido legible en celular. No inventes etapas para igualar ambos circuitos.

## Informes por espacio y celular

Seguí [referencias/informes-por-espacio.md](referencias/informes-por-espacio.md): catálogo propuesto para Red/Bodega/Administración, tablero de tarjetas como Lovable, generación real solo con fuentes verificadas y prueba obligatoria en celular.

## Tablero y Lista en todo el sistema

Seguí [referencias/tablero-y-lista.md](referencias/tablero-y-lista.md): selector compartido como Órdenes en todas las colecciones, mismas consultas y permisos, sin alterar procesos. Inventariá también las excepciones y conservá vistas especializadas.

## Mapa de vasijas elegido por Javier

Seguí [referencias/mapa-vasijas-prototipo.md](referencias/mapa-vasijas-prototipo.md) y sus capturas/fuentes: conservar fichas con forma y líquido de fondo. Para el mapa esta elección reemplaza poner una silueta pequeña al costado. Adaptá únicamente la presentación, no el store ni las reglas del prototipo.

## Inicios y operaciones visuales

Para pantallas de inicio y tarjetas especiales, seguí
[referencias/inicios-y-tarjetas.md](referencias/inicios-y-tarjetas.md).
Para trasiegos y cortes que muestran líquido entre las vasijas seleccionadas,
seguí [referencias/operaciones-animadas.md](referencias/operaciones-animadas.md).
Son ampliaciones en PR propios: primero proponé el diseño y esperá aprobación.
La vista previa no registra la operación; un video de la bodega y la animación
de botellas siguen pendientes de acordar con Javier.

## Cuándo parar y preguntar

- El rediseño obliga a cambiar una función de la base o un permiso.
- Una pantalla tiene un comportamiento que no entendés para qué sirve.
- Dos pantallas hacen casi lo mismo y unificarlas parece obvio.
- El auditor da cero pero la pantalla se ve mal en nocturno (hay un color
  puesto por `style=` o en un SVG).
- Hace falta una dependencia.

Preguntar cuesta un mensaje; reconstruir un proceso que se perdió cuesta un
cierre de mes.

## Criterios de aceptación de un lote

- `npm run build` termina sin errores ni advertencias nuevas.
- `auditar-ui.mjs --comparar` no marca ningún archivo que haya empeorado y los
  archivos del lote quedan en 0, salvo excepción escrita en el PR.
- Cada ítem de la ficha del paso 3 sigue funcionando y está tildado en el PR.
- Se ve bien y se lee en claro y nocturno, a 390 px y a 1280 px.
- Cada rol que usa la pantalla ve lo mismo que antes, ni más ni menos.
- La guía de estilos (`/guia-estilos`) muestra todo componente nuevo.
- Todo gráfico de la pantalla se anima la primera vez que aparece y termina en
  el valor exacto; con "reducir movimiento" aparece directo en su valor.
