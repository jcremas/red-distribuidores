# Trasiegos y cortes animados según la selección

## Principio

Representá la operación elegida con SVG y CSS, no con videos fijos ni una animación prehecha por combinación. Dibujá las siluetas reales de origen/destino y conectalas con mangueras, flechas y un trazo que sugiera el flujo. Es un esquema explicativo, no telemetría ni seguimiento físico en tiempo real.

Antes de implementar, leé los formularios y las acciones de trasiego/corte en la rama actual. Identificá de dónde salen los tipos, capacidades, volúmenes, unidades y aportes. No alteres validación de negocio, RPC, `name=`, permisos ni persistencia para hacer funcionar el dibujo. No agregues dependencias sin permiso.

## Estados separados

1. **Sin selección:** pedí elegir origen, destino y cantidades; sin líquido ficticio.
2. **Vista previa:** reflejá la selección actual y rotulá «Vista previa · no registrada». Cambiar la selección actualiza la escena, no mueve existencias.
3. **Guardando:** usá el estado real del formulario. La animación no prueba el éxito ni bloquea la operación.
4. **Guardado correcto:** ofrecé una reproducción breve como resumen con los datos confirmados. Rotulá «Operación registrada · representación visual».
5. **Error:** mostrale el error real y conservá la selección; nunca muestres «completado» porque terminó una animación.

Si la selección cambia durante una reproducción, cancelá la anterior y mostrale el nuevo esquema estático. Ofrecé «Reproducir vista previa»; no reproduzcas una escena en cada tecla que escribe el usuario. No registres una segunda operación por repetir la animación. No ofrezcas Deshacer para vino ni stock.

## Datos y representación

Usá un modelo de presentación derivado de datos existentes: ID y nombre de cada vasija, tipo, capacidad conocida, vino/lote identificado, volumen inicial y litros por aporte, más destino y valores finales autorizados. No inventes capacidades faltantes ni conviertas un dato desconocido en cero.

- Barrica → pileta: baja el nivel de origen y sube el destino; el trazo de la manguera indica dirección.
- Dos o más orígenes → un destino: cada conexión conserva identificador y litros. Mostrá aportes y porcentajes junto al gráfico, no solo con color.
- A igual cantidad transferida, alturas distintas según capacidad. El nivel visual puede derivarse de volumen/capacidad para explicar la vista previa; no reemplaza el porcentaje oficial de las vistas de la base ni recalcula el estado persistido.
- Las cantidades finales y límites provienen de las reglas existentes. No asumas que todas las operaciones conservan volumen sin mermas: mostrale las mermas si el circuito las contempla. Si faltan datos para una proyección fiable, no simules niveles finales.
- No dibujes como válida una selección que la validación existente rechaza. Identificá el error y deshabilitá solo la reproducción de la vista previa inválida, sin cambiar el proceso real.
- En cortes, porcentajes informativos derivados de los aportes seleccionados solo si la suma es positiva y las unidades coinciden. No etiquetes el resultado como receta aprobada.

## Movimiento

Animá trazo de flujo y niveles de forma sincronizada, manteniendo etiquetas legibles. Como propuesta inicial, 1–2 segundos con controles para reproducir y detener. No uses la duración para indicar cuánto tarda realmente un trasiego. Una manguera no debe atravesar nombres o números; en celular organizá orígenes arriba y destino abajo, sin desplazamiento horizontal obligatorio.

Respetá tokens y siluetas de `vasijas.md`. Mantené los identificadores y las flechas aunque los vinos tengan el mismo color. Con reducir movimiento, mostrá el esquema final estático y su resumen textual. No anuncies litros en cada fotograma al lector de pantalla; anunciá únicamente el cambio de selección o el resultado real.

## Pruebas que debe agregar Claude

Tomá valores esperados de casos aprobados y de las reglas existentes; los siguientes son casos sintéticos de presentación, no datos de la bodega:

- Trasiego sin merma: origen de 300 L con 180 L y destino de 1.000 L con 200 L; aporte de 60 L → 120 L (40 %) y 260 L (26 %). La base no cambia al previsualizar.
- Corte sin merma: aportes de 60 y 40 L → total 100 L, aportes 60 % y 40 %; incluir el volumen previo del destino cuando corresponda según el circuito.
- Selección vacía, capacidad desconocida, destino sin capacidad disponible, cantidad no válida y suma cero: no dibujar una transferencia completada ni dividir por cero.
- Cambio de selección: no quedan conexiones ni niveles de la escena anterior.
- Guardado fallido: ninguna señal de operación registrada.
- Reproducir de nuevo: cero escrituras adicionales.

Agregá tests de la transformación de datos de presentación y probá la escena real en navegador, con teclado, celular y reducir movimiento. Para probar éxito/error de guardado usá un entorno seguro o mocks: no hagas movimientos de vino de prueba en producción. Entregá el esquema en la guía de estilos con ejemplos rotulados, además de la integración con los formularios existentes. Declarar que se verificó visualmente exige haberlo abierto y usado.
