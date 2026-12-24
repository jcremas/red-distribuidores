# Tienda: carrito tipo ecommerce, alta de productos e imagen original

Javier quiere que el portal de clientes se use como una tienda en línea
(estilo WooCommerce) **sin pagos**: catálogo, ficha, carrito y confirmación que
genera el pedido. Además, la bodega tiene que poder **dar de alta productos** y
**subir la imagen original** de cada uno. Esta referencia cubre las tres cosas.

El aspecto y el comportamiento de referencia son los del MVP de Lovable. Sus
fuentes están en `assets/referencia-prototipo/` como documentación:

| Archivo | Qué muestra |
| --- | --- |
| `marco-tienda.tsx.txt` | marco propio del portal, botón del carrito con contador |
| `catalogo-tienda.tsx.txt` | catálogo con filtros en la URL |
| `producto-tarjeta.tsx.txt` | tarjeta del vino con cantidad y «Agregar» |
| `selector-cantidad.tsx.txt` | selector − / número / + en cajas |
| `carrito-estado.ts.txt` | qué guarda el carrito y cómo se confirma (en memoria) |
| `carrito-acciones.ts.txt` | sumar, cambiar cantidad, quitar y «Deshacer» |
| `carrito-panel.tsx.txt` | panel lateral «Tu pedido» |
| `confirmar-pedido.tsx.txt` | pantalla «Revisá y confirmá» |

**Copiá la presentación y el recorrido, no los datos ni la lógica.** El MVP
guarda todo en memoria, tiene precios de ejemplo (distribuidor + 22 %) y no
tiene login: nada de eso se traslada.

## 0. Antes de escribir código

Revisá el repositorio y presentale a Javier una matriz:

| Pregunta | Dónde mirar |
| --- | --- |
| ¿Ya existe un alta o edición de productos? ¿Quién puede usarla? | pantallas de Red y Administración, `acciones.ts`, políticas |
| ¿Qué campos tiene hoy un producto y cuáles ve el cliente? | tablas y vistas de productos |
| ¿De dónde sale el precio que ve cada cliente? | listas de precios, condiciones por cliente o distribuidor |
| ¿Cómo se calcula el stock disponible para vender? | stock en depósito, reservas, pedidos abiertos |
| ¿El portal de clientes ya tiene carrito o pedido en borrador? | rutas del portal, tablas de pedidos |
| ¿Ya se guardan imágenes o archivos en algún lado? | almacenamiento del proyecto, columnas de imagen |
| ¿Cómo entra hoy un pedido de cliente y quién lo asigna? | «Pedidos de clientes», funciones de la base |

Si el alta de productos o el guardado de imágenes **no existen**, hacen falta
cambios en la base, permisos y almacenamiento. Eso es justo lo que `SKILL.md`
marca como «parar y preguntar»: proponé el diseño (tablas, columnas, políticas,
carpeta de imágenes) y esperá la aprobación escrita de Javier antes de crear
una migración. Si existen, reutilizalos y mejorá solo la presentación.

## 1. El carrito

### Qué ve el cliente

1. **Botón del carrito siempre a la vista** en el encabezado del portal, con el
   número de cajas. En celular también: no se esconde detrás de un menú.
2. **Agregar desde la tarjeta y desde la ficha** con un selector de cantidad en
   **cajas** (la unidad de venta real; si el sistema vende por otra unidad,
   usá esa y decilo). El botón responde en el momento.
3. **Aviso con «Deshacer»** al sumar y al quitar. Deshacer está permitido acá
   porque el carrito todavía no es un pedido: no mueve stock ni cuenta
   corriente.
4. **Panel lateral «Tu pedido»** que se abre sin salir de la pantalla: imagen
   del producto, nombre, precio por caja, selector de cantidad, quitar,
   subtotal por renglón y total. En celular ocupa todo el ancho.
5. **Carrito vacío** con texto que invita a volver al catálogo, no un panel en
   blanco.
6. **Pantalla «Revisá y confirmá»**: renglones editables, dirección de entrega,
   fecha deseada, observaciones, resumen fijo al costado en PC y debajo en
   celular, y los tres pasos de lo que pasa después.
7. **Al confirmar se genera el pedido** y el cliente llega a «Mis pedidos» con
   el pedido nuevo destacado y su seguimiento gráfico
   ([seguimiento-pedidos.md](seguimiento-pedidos.md)).

### Sin pagos

- No hay tarjeta, pasarela, cupón de pago ni «pagar ahora». El botón dice
  **«Confirmar pedido»**, no «Comprar» ni «Pagar».
- El total se muestra como **«Total de referencia»** con la aclaración de que
  el distribuidor confirma el precio final y la entrega, salvo que el sistema
  real ya fije un precio firme para ese cliente: en ese caso mostrá el nombre
  que use el sistema.
- No agregues impuestos, envíos ni descuentos que el sistema no calcule hoy.

### Reglas que tiene que cumplir

- **El pedido se crea en el servidor**, por el mismo camino que usa hoy un
  pedido de cliente (misma función o acción, mismos permisos). El navegador
  manda productos y cantidades; **precio, cliente y stock los resuelve el
  servidor**. Nunca confíes en un precio o un total enviado desde la pantalla.
- **El circuito no cambia**: el pedido entra en su estado inicial real y la
  bodega lo asigna al distribuidor como hoy. El carrito no asigna distribuidor
  ni saltea etapas.
- **Un solo pedido por confirmación**: deshabilitá el botón mientras se envía
  y evitá duplicados si el cliente toca dos veces o recarga.
- **Si falla, no se pierde el carrito** y se explica qué pasó. Solo se vacía
  cuando el servidor confirma que el pedido existe.
- **Stock y precio se vuelven a comprobar al confirmar.** Si un producto ya no
  está disponible o cambió de precio, mostralo renglón por renglón y dejá que
  el cliente decida; no ajustes cantidades en silencio.
- **Productos inactivos o sin stock**: se ven como no disponibles o no se ven,
  según la regla actual del sistema; no se pueden sumar.
- **«Volver a pedir»** arma el carrito con los productos de un pedido anterior
  a **precios y disponibilidad de hoy**, y avisa lo que ya no está.
- **Aislamiento**: cada cliente ve solo su carrito, sus precios y sus pedidos.
  Probalo con dos cuentas.

### Dónde vive el carrito

Decidilo con Javier y dejalo escrito en el PR:

| Opción | Ventaja | Costo |
| --- | --- | --- |
| En el dispositivo del cliente | no toca la base | se pierde al cambiar de celular a PC |
| Guardado en la cuenta (pedido en borrador) | sigue entre dispositivos y la bodega puede ver carritos abandonados | requiere tabla o estado nuevo y permisos |

Si el sistema ya tiene un estado «borrador» para pedidos, usalo antes de
inventar algo nuevo. En cualquier caso guardá solo producto y cantidad: el
precio se calcula al mostrar y al confirmar.

### Movimiento

- Al agregar, una señal breve hacia el botón del carrito y el contador que
  cambia. En el MVP usa framer-motion; en el sistema real hacelo con CSS, sin
  dependencia nueva.
- Los renglones entran y salen suavemente; el total no salta de lugar.
- Con «reducir movimiento» no hay vuelo ni desplazamiento: solo cambia el
  contador y aparece el aviso.

### Celular (360 y 390 px)

- Tarjetas a una o dos columnas, con «Agregar» y cantidad de 44 px de alto.
- Panel del carrito a pantalla completa, con el total y «Revisar y confirmar»
  fijos abajo y la lista desplazable arriba.
- En la confirmación, el botón «Confirmar pedido» queda visible sin tener que
  recorrer toda la pantalla; el teclado no lo tapa.
- Nada depende de pasar el puntero por encima.

## 2. Alta y edición de productos

Es una pantalla **interna de la bodega**, no del cliente. Va en el espacio
donde hoy se administran los productos (verificalo en el menú real; no crees
un lugar nuevo si ya hay uno).

### Quién puede

Usá los roles existentes. Como el producto lleva precio, **el enólogo y el
operario no lo dan de alta ni ven sus precios**, salvo que `CLAUDE.md` diga
otra cosa. El permiso se comprueba en el servidor, no ocultando el botón.

### Campos propuestos

Partí de los campos que el producto **ya tiene**. De esta lista, agregá solo
los que falten y Javier apruebe:

| Grupo | Campos |
| --- | --- |
| Identidad | marca, nombre, línea, varietal, cosecha, código interno |
| Presentación | contenido (ml), botellas por caja, color del vino |
| Tienda | descripción corta, notas de cata, maridaje, crianza, graduación |
| Comercial | precio según el esquema vigente, destacado, novedad |
| Disponibilidad | activo/inactivo, visible en la tienda sí/no |
| Imagen | foto original del producto (sección 3) |

No inventes notas de cata, premios ni puntajes: si el campo está vacío, la
ficha no muestra esa sección.

### Cómo se usa

1. Lista de productos con Tablero/Lista
   ([tablero-y-lista.md](tablero-y-lista.md)), búsqueda y filtro por estado.
2. **«Nuevo producto»** abre el formulario en pasos cortos o secciones:
   identidad, presentación, tienda, imagen. Lo obligatorio primero.
3. **Vista previa de la tarjeta** tal como la verá el cliente, al lado del
   formulario en PC y debajo en celular, que se actualiza al escribir.
4. **Guardar como borrador** (no visible en la tienda) o **Publicar**. Un
   producto recién creado no aparece en la tienda hasta publicarlo.
5. **Editar** usa el mismo formulario. **Desactivar** lo saca del catálogo sin
   borrarlo.
6. **No se borra un producto con pedidos o stock.** Los pedidos anteriores
   siguen mostrando el nombre y el precio que tenían: editar un producto no
   reescribe pedidos ya hechos.
7. Validaciones claras junto a cada campo: nombre obligatorio, código único,
   cantidades y precios mayores que cero. Los errores del servidor se muestran
   sin perder lo que se cargó.

El alta de un producto **no crea stock**: el stock entra por el proceso que
ya existe (embotellado, ingreso). Si el producto no tiene stock, la tienda lo
muestra según la regla actual.

## 3. Imagen original del producto

### Qué pide Javier

Poder subir **la foto original** de cada producto, tal como la tiene la
bodega, y que la tienda la use en lugar de la botella ilustrada.

### Reglas

- **El original se guarda sin modificar**: mismo archivo, sin recortar, sin
  recomprimir, sin quitarle el fondo ni «mejorarlo». Es el que se puede volver
  a descargar.
- **Para mostrar se usan versiones derivadas** más livianas (por ejemplo una
  miniatura para la tarjeta y una mediana para la ficha), generadas a partir
  del original. Si el proyecto ya tiene un servicio de transformación de
  imágenes, usalo; si no, proponé cómo generarlas y esperá aprobación. No
  cargues el original de varios megas en cada tarjeta del catálogo.
- **Formatos**: JPG, PNG y WebP. HEIC (fotos de iPhone) solo si se puede
  convertir de forma confiable; si no, avisá con un mensaje claro. Proponé un
  tamaño máximo (por ejemplo 15 MB) y validalo en el navegador **y** en el
  servidor, junto con el tipo real del archivo.
- **Dónde se guarda**: en el almacenamiento del proyecto, con una ruta por
  producto y un nombre que no dependa del nombre original del archivo. El
  producto guarda la referencia, no la imagen dentro de la tabla.
- **Quién sube**: los mismos roles que editan productos. **Quién ve**: la
  imagen del producto publicado es visible para los clientes de la tienda; el
  original completo se descarga solo desde la pantalla interna.
- **Reemplazar** una imagen no rompe nada: la tienda pasa a mostrar la nueva y
  no quedan archivos huérfanos sin que nadie lo decida. **Quitar** la imagen
  vuelve a la alternativa.
- **Sin imagen**: se muestra la botella ilustrada con el color del vino (como
  en el MVP) o un marcador neutro. Nunca una imagen rota.
- **Texto alternativo**: por defecto «marca + nombre»; editable.
- **No generes ni retoques fotos de producto con IA** para completar las que
  falten: se muestra la alternativa hasta que la bodega suba la real.

### Cómo se sube

- Zona para **arrastrar** en PC y botón **«Elegir imagen»**. En celular el
  mismo botón abre **cámara o galería**.
- **Vista previa inmediata** antes de guardar, con peso y medidas.
- **Progreso real** de la subida, con cancelar. Si falla, se puede reintentar
  sin volver a llenar el formulario.
- La imagen se muestra **entera** (sin recorte) sobre el fondo de la tarjeta,
  con proporción fija para que el catálogo no salte al cargar. Las fotos
  apaisadas o cuadradas se ven completas, no deformadas.
- En nocturno la foto no cambia de color; cuidá el fondo de la tarjeta para
  que una botella oscura se distinga.

### Dónde aparece la imagen

Tarjeta del catálogo, ficha del producto, renglón del carrito, confirmación,
«Mis pedidos» y la vista interna de pedidos de clientes. Un solo componente de
imagen de producto, con su alternativa, usado en todos esos lugares.

## 4. Orden sugerido de PR

1. Matriz de la sección 0 y decisiones de Javier (sin código).
2. Componente de imagen de producto con alternativa + catálogo y ficha con el
   aspecto de tienda, usando los productos que ya existen.
3. Carrito y confirmación conectados al circuito real del pedido.
4. Alta y edición de productos (si faltaba) con vista previa.
5. Subida de la imagen original y versiones derivadas.

Cada uno en su rama y su PR, con lo que se probó y lo que no.

## 5. Pruebas

Con datos de prueba, nunca con pedidos reales en producción.

**Carrito**

- Agregar desde tarjeta y ficha; el contador y el total coinciden.
- Cambiar cantidad, quitar y «Deshacer» devuelven el estado anterior.
- Recargar la página y cambiar de pantalla no pierden el carrito (según la
  opción elegida).
- Confirmar crea **un** pedido en el estado inicial real; doble toque no crea
  dos. Aparece en «Mis pedidos» y en la bandeja de la bodega para asignar.
- Un precio o total manipulado desde el navegador no cambia el pedido creado.
- Producto sin stock o desactivado entre el agregado y la confirmación: se
  avisa y no se confirma en silencio.
- Fallo del servidor: mensaje claro y el carrito sigue ahí.
- Dos clientes distintos no ven el carrito ni los pedidos del otro.

**Productos**

- Alta con lo mínimo, alta completa, edición, desactivar y volver a activar.
- Un borrador no aparece en la tienda; al publicar, sí.
- Roles sin permiso no ven el alta ni pueden llamarla directamente.
- Un pedido anterior conserva nombre y precio después de editar el producto.

**Imagen**

- Subir JPG, PNG y WebP; rechazar un archivo que no es imagen y uno demasiado
  grande, con mensaje claro.
- El original descargado es idéntico al archivo subido (mismo tamaño en
  bytes).
- Reemplazar y quitar; el catálogo muestra el cambio.
- Foto vertical, cuadrada y apaisada: ninguna se deforma ni se corta.
- Sin imagen: se ve la alternativa en todos los lugares.
- Desde un celular: sacar la foto con la cámara y subirla.

**Siempre**

- 360/390 px y 1280 px, claro y nocturno, teclado, lector de pantalla en el
  carrito y en la subida, «reducir movimiento».
- Ninguna pantalla muestra pagos.
