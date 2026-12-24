# Seguimiento gráfico según quién pide

## Objetivo y referencia elegida

Javier quiere el seguimiento gráfico como «Mis pedidos» del prototipo, tanto para pedidos de distribuidores como para pedidos de clientes finales (vinotecas, restaurantes y otros clientes del portal). No son necesariamente el mismo circuito.

Leé `assets/referencia-prototipo/seguimiento-pedido.tsx.txt` y `mis-pedidos.tsx.txt` como referencia visual: tarjeta por pedido, identificador, estado textual, iconos conectados, etapa actual destacada, resumen de productos y responsable de entrega cuando está asignado. Son fuentes del MVP, no código listo para el repositorio real. No copies sus imports, store, semillas, precios, reglas ni rutas.

## Antes de implementar: identificá los circuitos reales

1. Leé pantallas, consultas, acciones, permisos y estados de los pedidos del repositorio actual, tanto del distribuidor a la bodega como del cliente final y su derivación. No deduzcas el tipo de pedido por el nombre del negocio: una vinoteca puede tener más de un rol. Usá la relación/tipo real del pedido y el contexto autorizado.
2. Presentá una matriz: tipo de pedido, solicitante, destinatario, estados reales, transiciones, quién actúa, fuente del estado, fechas disponibles, acciones permitidas y pantallas donde se muestra.
3. Proponé un ejemplo por circuito y esperá aprobación. Si falta información, preguntá; no agregues estados, columnas, consultas de negocio o migraciones solo para completar el dibujo.

## Diferenciá la presentación, no inventes el proceso

| Quién pide | Qué debe explicar el seguimiento |
|---|---|
| Cliente final (vinoteca/restaurante) | Que la bodega recibió el pedido, su asignación a un distribuidor cuando corresponda, la confirmación y la entrega, de acuerdo con los estados reales. Mostrá el distribuidor asignado solo cuando exista y sea visible para ese cliente. |
| Distribuidor | El avance de su pedido a la bodega, con las etapas y responsables comprobados en ese circuito. No insertes una etapa ficticia «Asignado a distribuidor» si ya es él quien pide. |
| Bodega / equipo interno autorizado | El mismo pedido y estado, con solicitante, responsable y siguiente acción permitida. Si el distribuidor gestiona un pedido derivado de un cliente, mostrá ese circuito, no el de su compra a la bodega. |

En el MVP del cliente los estados son Enviado → Derivado → Confirmado → Entregado y las etiquetas visuales son Recibido → Asignado → Confirmado → Entregado. Esta correspondencia solo es referencia: verificá el circuito actual antes de usarla. El circuito del pedido propio del distribuidor no se ha comprobado para esta ampliación.

## Componente compartido y útil

- Reutilizá un seguimiento configurable con etapas, estado actual y datos permitidos; no mantengas dos dibujos que interpreten estados por separado. La configuración sale de los circuitos comprobados y no modifica su lógica.
- Usá una lista ordenada de etapas con icono y texto. Diferenciá completada, actual y pendiente sin depender solo del color; marcá la etapa actual con `aria-current="step"`. Las líneas quedan detrás de los círculos.
- Mostrá fechas únicamente si están registradas. No generes horas ficticias, porcentajes de avance, fechas estimadas ni «en tiempo real» sin fuente. Una etapa actual todavía puede requerir trabajo: no la confundas con una etapa finalizada.
- La tarjeta resume número, fecha, estado, productos/cantidades y responsable visible. Ofrecé detalle e historial si existen. Importes y documentos solo según permisos, sin copiar valores del MVP.
- Hacé visible el siguiente paso en lenguaje claro y quién debe hacerlo. Ofrecé únicamente acciones ya autorizadas por el sistema. Repetir pedido, cancelar o confirmar no se habilitan por copiar los botones del prototipo.
- Cancelado o rechazado cortan el recorrido: mostrá estado, motivo y fecha reales cuando sean visibles. No pintes las etapas futuras como completadas ni inventes un historial si solo hay un estado actual. Para estados desconocidos mostrá el estado recibido y una presentación segura, sin asumir rechazo.
- La misma representación se usa en Mis pedidos, detalle, tarjetas del tablero y las vistas internas correspondientes. En Lista puede aparecer un resumen compacto con acceso al detalle. Cambiar Tablero/Lista no cambia el pedido ni su estado.

## Celular primero

A 360/390 px, mostrás la tarjeta en una columna y usás un recorrido vertical o compacto que conserve todas las etiquetas legibles; no achiques el texto hasta hacerlo ilegible ni fuerces desplazamiento horizontal de la página. En PC puede ser horizontal como el prototipo. Botones táctiles de al menos 44 px, texto largo sin superposiciones, teclado y claro/nocturno. No escondas responsables o etapas esenciales en información que solo aparece al pasar el puntero.

## Movimiento y actualización

La entrada de tarjeta y transición de estado pueden ser suaves y breves, sin falsas demoras, parpadeos ni bucles. Respetá reducir movimiento. El recorrido se detiene siempre en el estado confirmado por la fuente, no avanza solo con un temporizador. Un guardado fallido no adelanta el dibujo. No agregues un servicio de actualización en vivo o una dependencia sin aprobación.

## Verificación y entrega

- Probá cada estado de los dos circuitos con datos sintéticos en un entorno seguro; no hagas pedidos ni entregas de prueba en producción.
- Agregá tests de la correspondencia de estados comprobados a etapas, de cancelado/rechazado, de estado desconocido y de selección de circuito. Conservá las reglas de negocio existentes.
- Probá en navegador cliente, distribuidor solicitante, distribuidor receptor de derivación y equipo interno según permisos. Verificá aislamiento entre cuentas, también por acceso directo al detalle; no alcanza filtrar visualmente.
- Revisá 360/390 y 1280 px, claro/nocturno, teclado y reducir movimiento; incluí un responsable con nombre largo y un pedido sin asignar. Un usuario no ve precios, notas internas ni pedidos ajenos que antes no podía ver.
- Comprobá que tarjeta, lista y detalle coinciden y que las acciones reales exitosas actualizan el estado; los errores lo conservan. Separá implementado, probado y pendiente en el PR.

Esta referencia describe lo que Claude debe implementar y probar. No modifica el repositorio ni acredita que el seguimiento de los dos circuitos ya esté implementado.
