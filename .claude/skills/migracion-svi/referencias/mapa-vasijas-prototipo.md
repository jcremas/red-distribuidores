# Vasijas: reproducir el mapa del prototipo elegido por Javier

## Referencia que manda

Javier pidió que las vasijas se vean tal cual el mapa `/vasijas` del prototipo de Lovable. Para el mapa, esta referencia reemplaza la propuesta anterior de quitar el relleno de fondo y poner una silueta pequeña al costado. No confundas las fichas del mapa con los siete SVG detallados: esos se conservan para otras vistas y operaciones, sin imponerlos al mapa.

Mirá los archivos de `assets/referencia-prototipo/`: capturas reales a 1280×1800 en claro y nocturno, y cuatro fuentes como `.tsx.txt`/`.ts.txt`. Son documentación visual, no archivos para instalar tal cual. No copies imports, Zustand, semillas, rutas ni modelos del prototipo. Adaptá la presentación a los componentes y consultas actuales de Next.js. No instales framer-motion para reproducirla.

## Forma exacta del mapa

- Encabezado «Vasijas», litros totales, cantidad y ocupación disponibles; leyenda Tinto, Blanco, Rosado y Vacía. Usá datos autorizados, nunca los números de las capturas.
- Agrupá por establecimiento y, dentro, por nave. Encabezado de establecimiento con localidad y resumen. Cada nave va en un panel con título, cantidad, litros y vacías, cuando esos datos existan.
- Panel con fondo `card`, borde `border`, radio de la guía y sombra muy tenue. Separación vertical entre establecimientos: 32 px. Paneles: una columna, dos desde 1280 px si hay espacio.
- Dentro del panel, grilla con separación de 10 px. La referencia usa 3 columnas en celular, 4 desde 640 px, 6 desde 1024 px y vuelve a 4 desde 1280 px al dividir los paneles. Adaptá a la anchura real del contenido sin recortar códigos; no fijes ancho total ni provoques scroll horizontal.
- Cada ficha ocupa el ancho de su celda, alto 96 px (112 px en variante grande), borde 1 px y espacio interno 8 px.
- Tanque: parte superior redondeada 24 px, inferior 8 px. Pileta: radio 8 px. Barrica o grupo de barricas: forma abombada `border-radius: 40% / 22%`. Conservá tipos reales: el prototipo llama `barricas` al grupo, no cambies el valor `barrica` de la base. Otros tipos: no inventes equivalencias; reutilizá la representación actual o acordá una extensión sin cambiar los tres tipos elegidos.
- Arriba: código a la izquierda (11 px, semibold) y punto del vino a la derecha. Abajo: porcentaje (14 px, semibold) y código del lote (10 px). El lote puede truncarse, pero el detalle completo debe ser accesible.
- El líquido es una capa absoluta de ancho completo, anclada abajo, recortada por la forma de la ficha. Su altura coincide con la ocupación; textos y puntos quedan encima. Tinto usa opacidad 0,32, blanco/rosado 0,55 como referencia clara. Usá tokens de vino, no colores de alarmas.
- Vacía real: fondo transparente, borde discontinuo, «—» y «Vacía». Si hay litros pero falta el lote o falla una consulta, NO copies el atajo del prototipo que la trata como vacía: mostrale «Sin lote» o «Sin datos» según corresponda, sin ocultar litros.

## Interacción

Ficha como botón o enlace según el flujo real; nombre accesible con identificador. Abre la ficha real sin modificar existencias. Hover: subida de 2 px y sombra suave; foco visible. Tooltip con código, lote/nombre, litros y capacidad. En celular, no dependas del tooltip para llegar a datos o acciones. No anides botones dentro de un enlace.

Agrupá y filtrá por ID de establecimiento MÁS nave: la fuente del prototipo filtra por nombre de nave solamente y no debe trasladarse como lógica al sistema real, porque dos establecimientos pueden repetir nombre.

## Datos y permisos

Leé primero consultas, tipos y permisos actuales. Obtené ocupación de la vista oficial, no recalcules reglas persistidas. Capacidad desconocida o porcentaje ausente no equivalen a vacío. Recortá solo la altura dibujada al rango 0–100, sin ocultar el valor real ni sus alarmas. Conservá redondeo y formato oficial es-AR. No alteres RPC, formularios, stock, cortes ni movimientos.

## Entrada y niveles: sin falsas cargas

La referencia actual anima por establecimiento: opacidad 0→1, desplazamiento vertical 10→0 px, duración 280 ms y separación 45 ms entre bloques. No promete que cada vasija entre individualmente; reproducí primero este ritmo, sin retrasos inventados ni esqueletos si ya hay datos.

La regla anterior de gráficos sigue vigente para el llenado: si se agrega entrada del líquido, hacela una sola vez al mostrar datos, con escala vertical desde abajo (450–900 ms), conservando altura final exacta y etiquetas quietas. No animes cientos de fichas fuera de pantalla ni reinicies al editar, filtrar o guardar. Los cambios reales pueden transicionar suavemente desde su nivel previo. Con reducir movimiento: todo estático y completo. No copies `useListo` ni esperas simuladas.

## Claro y nocturno

La captura clara define composición y aspecto. La nocturna documenta el mismo mapa, pero evidencia texto claro con poco contraste sobre rellenos pálidos: es un defecto a corregir, no un efecto a copiar. Conservá geometría y nivel; ajustá opacidad por tema o agregá respaldo discreto bajo los textos con tokens. Validá texto normal a 4,5:1 y controles/foco a 3:1; no asumas que un token garantiza contraste sobre cualquier vino. No copies blanco fijo ni hagas desaparecer los niveles para resolverlo.

## Aceptación antes de extender

1. Sumá estas fichas a la guía de estilos real, con tanque, pileta y barrica/grupo, tinto/blanco/rosado, vacía, sin datos y niveles 1/50/99/100 %.
2. Probá claro/nocturno, teclado, reducir movimiento y 390/1280 px, códigos largos y dos naves con el mismo nombre en distintos establecimientos.
3. Comprobá que código, porcentaje y lote se leen, líquido coincide con dato y clic abre la ficha correcta. No hagas movimientos de prueba en producción.
4. Presentá comparación con las capturas y aclaración de diferencias necesarias por datos reales, tipos extra y accesibilidad.
5. Declaración de evidencia: las capturas se tomaron y revisaron en el prototipo; no prueban implementación, permisos ni funcionamiento dentro de GitHub. Claude debe comprobar eso en su rama.
