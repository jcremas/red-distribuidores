# Fluidez: que el trabajo no se corte

Diez mejoras, en el orden en que conviene hacerlas. Cada una es un PR propio,
se prueba primero en **CRM, Órdenes y Pedidos**, y recién después se lleva al
resto. Ninguna agrega reglas de negocio ni dependencias.

La app es Next.js 15 con Server Components y Server Actions: el estado que
importa vive en la URL y en la base. Estos patrones respetan eso.

## 1. Volver sin perder el contexto

Hoy: los filtros de las listas nuevas viven en la URL (`armarUrl`,
`BarraLista`) y las fichas laterales se abren por `?ver=` con
`scroll={false}`.

Falta:

- **Todas** las listas con sus filtros, búsqueda, orden, pestaña y vista en
  la URL. Nada de eso en `useState`.
- El enlace "Volver" de una página de detalle regresa a la lista **con sus
  filtros**. Pasá la URL de origen en un parámetro (`?de=` codificado) y
  validá que empiece con `/` antes de usarlo; si falta, volvé a la lista
  limpia.
- Después de guardar, `volver(...)` regresa a la URL de origen, no a la lista
  sin filtros.
- Scroll horizontal del tablero del CRM y pestaña activa: guardalos en
  `sessionStorage` por ruta y restauralos al montar.
- El menú recuerda su estado (ya lo hace con `localStorage`: no lo rompas).

Prueba: filtrar, abrir un registro, guardar un cambio, volver. La lista está
igual que antes de salir.

## 2. Acciones rápidas en cada fila

- Las 2 o 3 acciones más usadas de cada registro, en la fila: lote (Análisis,
  Trasiego, Crear orden), pedido (Confirmar, Registrar pago), oportunidad
  (Mover de etapa, Agendar tarea), alarma (Resolver, Posponer).
- Son enlaces a los formularios que ya existen o formularios mínimos que
  llaman a la acción que ya existe. No se crea una acción nueva para lo mismo.
- En PC pueden aparecer al pasar el puntero **y** al enfocar con teclado. En
  celular siempre hay un botón "⋯" visible de 44 px que abre el mismo menú.
  Nada puede depender solo del puntero.
- Cada acción se muestra solo al rol que puede ejecutarla. La base lo va a
  rechazar igual, pero un botón que siempre falla es peor que no tenerlo.

## 3. Selección múltiple

- Casilla por fila y "Seleccionar todo lo visible". Con selección, aparece
  una barra fija abajo: "N seleccionados · acción · acción · Cancelar".
- La acción en lote es una Server Action que recorre los ids y llama, **uno
  por uno, a la misma función de la base** que la acción individual. Así cada
  registro pasa por las mismas validaciones y permisos.
- El resultado se informa completo: "7 hechos, 1 no: «motivo de la base»".
  Nunca "listo" si alguno falló.
- Empezá por acciones reversibles: asignar responsable, posponer, exportar.
  Confirmar pedidos o pagos en lote se consulta antes con Javier.

## 4. Respuesta inmediata con Deshacer

- `useOptimistic` para que el cambio se vea al instante; si la acción falla,
  la pantalla vuelve atrás y muestra el motivo.
- "Hecho · Deshacer" durante unos segundos **solo donde existe una operación
  inversa real y segura**: mover una oportunidad de etapa, posponer o
  reabrir una alarma, marcar una tarea.
- **Nunca** en movimientos de vino, stock, cuenta corriente, pagos ni
  facturación. Eso se anula con las funciones de anulación que ya existen,
  con confirmación y dejando rastro. Un "Deshacer" ahí sería mentirle al
  usuario sobre lo que pasó en la base.

## 5. Buscador que también ejecuta

`components/svi/paleta.tsx` ya busca registros y pantallas. Sumale:

- Las acciones de "+ Registrar" del espacio actual (salen de `lib/menus.ts`:
  misma lista, no una copia).
- Vistas con filtro: "Órdenes vencidas", "Pagos por confirmar", "Pedidos por
  entregar": son enlaces a la lista con sus parámetros.
- "Ir a Red / Bodega / Administración".
- Últimas 5 búsquedas y últimos registros abiertos, en `localStorage`.
- Todo con teclado: flechas, Enter, Escape. El resultado activo se anuncia.
- Los resultados respetan el rol: la búsqueda del servidor ya corre con la
  sesión del usuario; no agregues una consulta que saltee eso.

## 6. Formularios cortos que no pierden lo cargado

- Primero lo indispensable; lo demás bajo "Más detalles" (`<details>`), que
  se abre solo si alguno de esos campos tiene valor o error.
- Valores por defecto: fecha de hoy (`hoy()` de `lib/format`), responsable
  actual, último depósito o vasija usada.
- **Si la acción devuelve error, el formulario conserva lo cargado.** Las
  acciones terminan con `volver(ruta, { error })`, que redirige: comprobá en
  cada formulario si lo cargado se pierde. Si se pierde, dos caminos:
  `useActionState` devolviendo los valores, o un borrador en `sessionStorage`
  por formulario que se restaura al volver y se borra al guardar bien.
- El error va al lado del campo cuando se sabe cuál es; el aviso general
  queda para lo demás.
- En celular, Guardar queda fijo abajo (`PieRegistrar`) y el teclado no lo
  tapa.
- No cambies los `name=`: la acción espera esos.

## 7. Movimiento con significado

- Con CSS, como hoy: `svi-panel` (panel que entra), `svi-aparecer` (tarjetas
  al cargar). Sin librería nueva.
- Movimiento solo donde explica un cambio: el panel sale del borde, la fila
  recién creada se destaca un instante (`bg-accent` que se apaga), el
  contador cambia sin mover la tarjeta, lo resuelto se va con una transición
  corta.
- Duraciones de 150 a 280 ms. Nada en bucle.
- Los gráficos se animan la primera vez que aparecen: las barras crecen hasta
  su valor, la línea se dibuja y la vasija se llena desde el fondo. Ver
  [graficos.md](graficos.md). No se re-animan en cada refresco ni al pasar el
  puntero.
- Todo dentro de `@media (prefers-reduced-motion: reduce)` queda sin
  animación, como ya hacen `svi-panel` y `svi-aparecer`.

## 8. Avisar los cambios de otros sin mover la pantalla

- Cuando hay datos nuevos, un aviso discreto: "Hay cambios nuevos ·
  Actualizar". Al tocar, `router.refresh()`.
- Nunca reordenes ni refresques una lista sola mientras alguien la usa.
- Camino simple y sin infraestructura: volver a consultar un contador liviano
  cuando la pestaña recupera el foco y cada tanto mientras está visible.
  Supabase Realtime es una decisión aparte (costo, permisos por tabla): se
  consulta con Javier antes.

## 9. Inicio según el momento

- El Inicio ordena sus bloques por lo que hay para hacer: en vendimia,
  recepciones y fermentaciones arriba; con pedidos por vencer, esos primero.
- El criterio sale de datos que ya existen (alarmas, recomendaciones,
  vencimientos). **No se inventan reglas en el front.** Si falta una regla, se
  propone como vista o función en la base.
- Arriba de todo, una acción concreta ("Tenés 3 pagos para confirmar →"), no
  solo indicadores.

## 10. Estados reales

Hoy no hay `loading.tsx` ni `error.tsx` en `app/`.

- `loading.tsx` por grupo de rutas con esqueletos de la forma real
  (encabezado, tarjetas, filas). Nunca un spinner solo ni una espera
  simulada.
- `error.tsx` con qué pasó en palabras del usuario y "Reintentar".
- Botones de enviar con estado "Guardando…" (`useFormStatus`, ya está en
  `Enviar` y `EnviarSvi`: usalos siempre).
- Sin conexión: el patrón de `components/sin-conexion.tsx` de bodega.
- Estado vacío con el siguiente paso: "Todavía no hay pedidos · Crear
  pedido". Distinto de "ningún resultado con estos filtros · Limpiar".

## Qué no hacer

- Estado de pantalla en memoria que se pierde al recargar.
- Gestos ocultos (deslizar para borrar) como único camino.
- Actualizar la pantalla antes de saber que la base aceptó, sin camino de
  vuelta si falla.
- Calcular en el front un saldo, un stock o un estado para "ganar tiempo".
- Animar para que parezca rápido algo que es lento: medí y arreglá la
  consulta.
