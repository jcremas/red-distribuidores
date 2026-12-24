# Tablero y Lista en todo el sistema

## Requisito de Javier

Ofrecé un selector «Tablero / Lista» como el de Órdenes de trabajo en todas las pantallas que presentan colecciones de registros del sistema. Aplicalo transversalmente en Bodega, Red, Administración y portal, sin cambiar sus datos, permisos ni procesos. No lo limites a Órdenes.

«Todo el sistema» requiere revisar todas las pantallas, no inventar un kanban en un formulario, ficha individual, configuración sin colección o gráfico. En esas pantallas conservá la vista adecuada y documentá la razón. No descartes una colección porque carece de estados: puede tener tablero de tarjetas sin columnas de proceso. Si hay una vista especializada útil (mapa de vasijas, calendario, gráfico), conservála como opción adicional; no la reemplaces por la fuerza.

## Antes de cambiar pantallas

Inventariá las rutas reales en la rama actual: colección, consultas, filtros, búsqueda, orden, paginación, acciones, permisos y vistas actuales. Proponé la agrupación de cada tablero con campos existentes. Entregá una matriz con ruta, Lista, Tablero, agrupación, vista adicional, roles y pruebas; anotá las excepciones con motivo para que Javier las revise. No afirmes que todas están terminadas sin revisar el inventario completo.

La referencia documental `assets/referencia-prototipo/ordenes-tablero-lista.tsx.txt` muestra la experiencia de Lovable. No copies su store, semillas, acciones, imports o reglas al repositorio. Reutilizá los componentes y la guía de estilos real; agregá allí el selector y patrones nuevos. No agregues dependencias para hacer las vistas.

## Selector compartido

- Dos opciones visibles, texto e ícono: «Tablero» (Kanban), «Lista» (List). Nombres accesibles «Vista tablero» y «Vista lista»; una sola activa y nunca ambas deseleccionadas.
- Ubicalo en el encabezado, junto a filtros pero separado conceptualmente: «Mías/Todas» filtra; «Tablero/Lista» solo cambia la presentación.
- Conservá aspecto compacto, bordes suaves y tokens semánticos del sistema, con estado activo legible en claro/nocturno. En celular no desaparece ni se recorta.
- Manejá la elección en la URL según el router real (Next.js en GitHub): por ejemplo `vista=tablero`/`vista=lista`, respetando parámetros y enlaces ya existentes como `kanban` si se usan. No copies TanStack Router al sistema real.
- Cambiar vista no borra filtros, búsqueda, orden, registro abierto o selección; conservá IDs seleccionados si hay selección múltiple. Cerrar una ficha vuelve al contexto correcto.
- Abrir un enlace compartido o recargar conserva la vista de la URL. No guardes preferencia en browser storage ni agregues tablas por una migración visual; si se pide persistencia entre dispositivos, acordá el mecanismo existente con Javier.

## Mismos registros y acciones

Usá la misma consulta y conjunto filtrado autorizado como fuente de ambas vistas. Cambiar vista no dispara escrituras ni altera estados. No omitas registros que tengan estados desconocidos: mostralos en una agrupación explícita o sin clasificación, sin inventar estado de negocio.

Lista: filas legibles, campos comparables, estado, fecha/responsable si existen y acciones permitidas. En celular priorizá columnas y permití abrir el detalle; no recortes controles.

Tablero: tarjetas con identificador, título, datos principales, estado y acción de detalle; columnas por estados reales cuando existen. Para catálogos o maestros sin estados, tablero en grilla de tarjetas, agrupado opcionalmente por categoría existente. No inventes fases como «Pendiente/Hecho» en Productos o Clientes.

Las acciones deben estar disponibles en ambas vistas, aunque estén organizadas distinto. No copies el atajo del prototipo que solo muestra «Pasar a…» en tablero: si el rol puede hacer esa acción en el sistema, debe poder acceder a ella también desde Lista o su ficha.

No mezcles totales globales con filas de una página. Definí alcance de paginación y contadores explícitamente; preservá filtros y orden. Con muchas filas, reutilizá la paginación/carga existente y no descargues toda la base para pintar un kanban. Si paginar por columna requiere nuevas consultas, preguntá antes y no prometas igualdad global con una muestra parcial.

## Propuesta de aplicación (verificar antes)

| Colección | Tablero propuesto | Lista |
|---|---|---|
| Órdenes, tareas, pedidos, solicitudes, compras | Columnas por estados del circuito actual | Registros comparables con sus estados |
| CRM | Etapas reales de la oportunidad; contactos sin etapa en tarjetas | Contactos/oportunidades según la colección real |
| Productos, clientes, distribuidores, proveedores | Grilla de tarjetas, categoría existente si aporta | Tabla o lista compacta |
| Lotes y vasijas | Tarjetas con estado/tipo disponible; conservar mapa como opción | Datos técnicos comparables |
| Análisis, muestras, movimientos | Tarjetas por estado/tipo/fecha disponible, sin crear flujo ficticio | Historial o registros |
| Pagos, cobranzas, cuenta corriente | Tarjetas por clasificación real, solo para roles permitidos | Vista contable intacta con acceso equivalente |
| Portal: catálogo y pedidos | Productos en grilla; pedidos según estados reales | Lista alternativa; no agregar pagos |

Esta tabla es un criterio de diseño, no un inventario confirmado ni permiso para cambiar reglas. Las otras colecciones que encuentre Claude también deben evaluarse.

## Tablero no significa arrastrar automáticamente

Primero implementá el cambio de presentación. Arrastrar una tarjeta para cambiar estado es otra funcionalidad: requiere autorización, validación y acción real existente. No lo agregues silenciosamente. Conservá botones y teclado; si el circuito requiere completar datos o confirmar, abrí ese paso. Nunca hagas cambios financieros, de vino, stock o facturación por una interacción visual improvisada.

## Movimiento y estados

Transición breve al cambiar presentación, sin flash ni falsa carga. No repitas animaciones largas de todas las tarjetas en cada filtro. Respetá reducir movimiento; no robes foco ni movás controles bajo el puntero. Mostrá carga, error, vacío y registros no clasificados con texto útil. En celular, columnas apiladas o navegación de columnas accesible, sin obligar a recorrer una página horizontal enorme.

## Pruebas y entrega

- En cada colección, mismas identidades visibles para el mismo alcance/página/filtro en ambas vistas; no duplicados ni desaparecidos por estado desconocido.
- Alternar mantiene búsqueda, filtros, orden, selección y permisos. Recargar y abrir URL conserva la vista.
- Abrir registro y volver conserva contexto; acciones accesibles desde ambas vistas, sin escrituras por alternar.
- Claro/nocturno, 390/1280 px, teclado, reducir movimiento, vacío/error/cargando y datos largos.
- Agregá tests de cualquier transformación o agrupación nueva, con estados desconocidos, IDs repetidos y filtros. No hagas transacciones de prueba en producción.
- Presentá primero Órdenes y una colección sin estados para aprobación; luego extendé por lotes pequeños hasta cubrir el inventario. No declares «todo el sistema» sin matriz completa y pruebas por pantalla/rol.
