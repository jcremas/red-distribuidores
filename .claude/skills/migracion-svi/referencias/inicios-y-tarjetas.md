# Inicios útiles y tarjetas especiales

## Objetivo y alcance

Diseñá cada inicio para responder «¿qué tengo que hacer hoy?» antes de «¿cómo está todo?». Hacelo atractivo con jerarquía, espacio, ilustraciones y movimiento breve, no con una colección de números sin acción.

Estas son propuestas de diseño, no afirmaciones sobre qué consultas o tarjetas existen en la rama actual. Antes de implementarlas, identificá las rutas de inicio reales, las consultas, los filtros y permisos. Reutilizá lo disponible; si falta información, consultá a Javier. No crees consultas de negocio, tablas ni indicadores nuevos como parte de una migración visual.

Leé primero `CLAUDE.md` y la guía de estilos real. Reutilizá sus tarjetas, botones, chips e íconos. Sumá a esa guía cada componente nuevo y sus estados claro/nocturno, celular/PC, vacío/error/cargando. No copies el store ni los datos de ejemplo de Lovable.

## Composición común

1. **Encabezado corto:** nombre del espacio y contexto relevante. No uses un saludo enorme que empuje las tareas fuera de pantalla.
2. **Qué requiere atención:** hasta tres prioridades visibles inicialmente, con acceso al resto. Ordená por urgencia real, usando reglas existentes; si la prioridad no está definida, acordala antes.
3. **Acción principal:** una acción permitida y relevante; las secundarias no compiten por tamaño.
4. **Resumen de trabajo:** pocas tarjetas que llevan a listas o fichas con el filtro correcto. Conservá ese contexto al volver.
5. **Actividad reciente:** solo eventos reales que ese usuario pueda ver. Si no hay datos, mostrá un estado vacío útil, no actividad ficticia.

No impongas la misma pantalla a todos los perfiles. La información financiera respeta los permisos actuales, también en tarjetas, tooltips, gráficos, buscadores y datos enviados al navegador. Enólogo y operario no ven plata.

## Tarjetas especiales: cada una tiene un trabajo

| Tarjeta propuesta | Qué debe explicar | Acción útil | Condición de uso |
|---|---|---|---|
| Atención hoy | Cuántos registros necesitan atención y por qué | Ver lista filtrada | Existe una regla real de urgencia |
| Próxima tarea | Registro, motivo, vencimiento y responsable si corresponde | Abrir tarea | Hay tareas accesibles al rol |
| Pedido por asignar | Cliente, pedido y estado de derivación | Abrir pedido para asignar | El usuario puede asignar y los datos existen |
| Estado de vasija | Silueta, identificador, vino, volumen y capacidad conocidos | Abrir ficha | Datos válidos y permiso |
| Operación seleccionada | Origen, destino y cantidades de un trasiego o corte | Revisar selección | Hay una selección vigente; no inventar una operación |
| Tendencia breve | Valor, unidad, período y comparación verificable | Ver detalle | Hay serie real; nunca inventar porcentajes |
| Continuar trabajo | Borrador o tarea pendiente real | Continuar | Existe un mecanismo real de recuperación |
| Repetir pedido | Pedido previo elegible | Revisar cantidades | El circuito actual lo permite; no confirmar automáticamente |

Una tarjeta especial no significa que todas tengan formas o animaciones distintas. Compartí estructura, bordes, tipografía y acciones; diferenciá por contenido y función.

## Anatomía de una tarjeta

- Título concreto; evitá «Información» o «Resumen» sin contexto.
- Dato o tarea principal, unidad y período cuando corresponda.
- Una frase breve que explique por qué importa.
- Ícono coherente con Navegación SVI; ilustración cuando mejora la comprensión.
- Acción explícita: «Ver pedidos sin asignar», no «Ver más» en todas.
- Estado legible por texto además de color. Verde, ámbar y rojo solo para estados y alarmas.
- Si toda la tarjeta es un enlace, no anides botones o enlaces dentro. Si hay varias acciones, usá controles separados con nombres accesibles.
- No escondas acciones al pasar el puntero: deben estar disponibles con teclado y en celular.

No uses cifras decorativas, premios, testimonios, garantías, capacidades, actividad, márgenes ni tendencias inventadas. Ausencia de datos no equivale a cero.

## Propuesta por espacio

### Bodega

Priorizá operaciones y órdenes que requieren atención, controles de calidad pendientes y situación de vasijas, si están disponibles. Una vasija destacada puede mostrar su silueta y nivel; no dibujes cientos animándose a la vez. Las operaciones deben abrir su formulario o ficha real, no ejecutarse con un clic desde un dibujo.

### Red

Priorizá pedidos por revisar o asignar, tareas comerciales y disponibilidad relevante. Separá «pedido enviado por cliente» de «pedido confirmado»: no des por terminada la derivación. Los importes aparecen solo para roles autorizados.

### Administración

Priorizá recepción pendiente, compras y obligaciones según los datos y permisos existentes. No agregues fórmulas de cashflow, vencimientos ni reglas financieras nuevas para llenar una tarjeta.

### Portal de clientes

Buscá una tienda de vinos especial, pero rápida para pedir:

- Presentación breve de la bodega, con acceso visible al catálogo.
- Vinos destacados con foto real cuando exista, nombre, variedad, presentación, precio permitido y acción para sumar o abrir ficha.
- Pedido en curso y acceso a su revisión.
- Estado de pedidos enviados, usando los estados reales del circuito.
- Repetir un pedido anterior solo si existe y es elegible; revisar antes de enviar.

No agregues pagos: el ok genera el pedido y la bodega lo asigna al distribuidor. La presentación no reemplaza ni altera ese circuito.

**Recorrido de la bodega y botellas animadas: pendientes de acordar.** Antes de producir, preguntá a Javier qué material real tiene y aprobá el guion, estilo y costo. No hay video aprobado ni permiso para fabricar un recorrido que parezca la bodega real. Una escena generada debe identificarse como conceptual. No subas material a servicios externos sin permiso para ese destino.

Como propuesta de integración, no como decisión cerrada: recorrido corto, sin sonido automático, controles de pausa/repetición, imagen alternativa y menor espacio en celular. Nunca obligar a verlo antes de comprar ni usar una portada que tape los productos.

## Movimiento con utilidad

- Entrada de tarjetas breve y discreta, sin saltos de posición.
- Barras y vasijas siguen `graficos.md`: llegan al valor exacto, no se reinician en cada render.
- Trasiegos y cortes siguen `operaciones-animadas.md`: la escena responde a la selección.
- Ninguna tarjeta parpadea o se mueve indefinidamente para llamar la atención.
- Con «reducir movimiento», contenido completo y estático; no ocultar información.
- Una actualización no reordena las tarjetas debajo del puntero ni roba foco. Señalá datos nuevos sin perder contexto.

## Verificación y entrega

Probá cada inicio en claro/nocturno, 390 y 1280 px, teclado y reducir movimiento. Comprobá que las acciones abren el registro o filtro correcto y que los roles no reciben datos que no deben ver. Verificá carga, vacío, error, datos largos y unidades. No muestres números viejos como actuales si una consulta falló.

En el PR incluí una tabla: tarjeta, consulta de origen, regla de prioridad existente, roles, acción/destino, estados probados. Adjuntá capturas y describí qué no pudiste comprobar. Antes de extender el patrón a todos los inicios, mostrale a Javier uno de Bodega y uno del portal, con datos reales autorizados o ejemplos explícitamente rotulados en una demo aislada.
