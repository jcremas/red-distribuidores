# Informes de Red, Bodega y Administración

## Objetivo y evidencia

Javier quiere informes para cada espacio, presentados como el tablero de tarjetas de `/informes` de Lovable, también en celular. La fuente documental `assets/referencia-prototipo/informes.tsx.txt` contiene ocho tarjetas: existencias por vasija, movimientos, vendimia, declaración mensual, costo por lote, trazabilidad, ventas por distribuidor y antigüedad de deuda. **En ese prototipo Generar solo muestra un aviso: no produce un archivo.** No copies ese aviso de éxito como si fuera una generación real.

El catálogo siguiente propone informes a evaluar; no afirma que existan consultas, exportaciones o datos suficientes en GitHub. Antes de implementar, inventariá los informes actuales y sus permisos, fuentes, fórmulas y formatos. Reutilizá lo existente y acordá cualquier dato o cálculo nuevo con Javier. No crees tablas, procesos ni reglas contables por una migración visual.

## Catálogo propuesto

### Bodega

| Informe | Contenido útil | Filtros/condiciones |
|---|---|---|
| Existencias por vasija y lote | Litros, capacidad, ocupación, vino y estado a una fecha | Establecimiento, nave, tipo, lote; histórico solo si hay fuente histórica |
| Libro de movimientos | Origen, destino, tipo, litros y fecha; trasiegos, cortes, mermas, rellenos | Período, establecimiento, lote, tipo; reglas reales de signos y merma |
| Parte de vendimia | Recepciones, kilos, productor, varietal y mediciones disponibles | Campaña, productor, establecimiento; rendimiento solo con fórmula validada |
| Trazabilidad de lote | Uva, elaboraciones, movimientos, cortes, embotellado y destino conocido | Lote/campaña; no inventar vínculos faltantes |
| Calidad y análisis | Mediciones, fechas, muestras, desvíos y recomendaciones registradas | Lote, análisis, período; límites existentes |
| Órdenes de trabajo | Estado, responsable, vencimiento, tareas realizadas y pendientes | Período, estado, responsable; reglas actuales de vencimiento |
| Barricas y rellenos | Grupo/vasija, contenido y registros de relleno | Sala, lote, período; sin estimar merma sin datos |
| Embotellado | Lote, fecha, volumen, unidades y pérdidas registradas | Período, lote, producto; unidades y conversiones oficiales |
| Inventario físico y diferencias | Conteo, existencia registrada y diferencias verificables | Fecha, establecimiento; no ajustar stock automáticamente |
| Resumen para INV | Existencias y movimientos requeridos por el circuito actual | Mes/establecimiento; verificación normativa y formato oficial pendientes |
| Costos por lote | Conceptos, costo por litro y valoración si existen | Solo roles con permiso financiero; fórmulas contables existentes |

### Red

| Informe | Contenido útil | Filtros/condiciones |
|---|---|---|
| Ventas por distribuidor | Unidades, importes autorizados, productos y evolución | Período, distribuidor, zona; distinguir pedido, entrega, venta y factura |
| Pedidos y cumplimiento | Enviados, asignados, confirmados, entregados y pendientes | Cliente, distribuidor, estado, período; usar estados reales |
| Stock en la red | Existencias por distribuidor y producto | Distribuidor, producto, fecha; distinguir stock reportado y disponible |
| Rotación de productos | Salidas y existencias del período | Solo si hay series suficientes y fórmula aprobada; no inferir ventas desde pedidos |
| Clientes y actividad comercial | Contactos, oportunidades, tareas y etapas existentes | Responsable, zona, etapa, período; acceso por perfil |
| Campañas y apoyo comercial | Actividad/resultados registrados | Campaña/período; no calcular ROI sin costo y atribución reales |
| Cuenta corriente y antigüedad de deuda | Saldos, movimientos, vencimientos y tramos definidos | Distribuidor/cliente, fecha de corte; solo roles autorizados |
| A facturar | Registros pendientes según el circuito | Período, distribuidor; no emitir factura al generar |
| Conteos y devoluciones | Cantidades, estado y diferencias de registros | Producto, distribuidor, período; no ajustar stock al exportar |

### Administración

| Informe | Contenido útil | Filtros/condiciones |
|---|---|---|
| Compras y solicitudes | Solicitudes, órdenes, proveedor, estado y cantidades | Período, proveedor, estado; no mezclar aprobado con recibido |
| Recepción pendiente | Solicitado/recibido/pendiente según registros | Proveedor, orden, depósito; conversiones oficiales |
| Existencias de insumos | Stock por insumo y depósito | Fecha/depósito; valoración solo si corresponde al rol |
| Necesidades y abastecimiento | Faltantes y necesidades ya calculadas por el sistema | Período, insumo, producción; no inventar mínimos |
| Producción y consumo | Órdenes, productos, insumos consumidos y diferencias | Período, receta/producto; no cambiar la receta |
| Proveedores y pendientes | Compras y obligaciones registradas | Proveedor, vencimiento, estado; acceso financiero |
| Cashflow | Entradas/salidas registradas y proyección existente | Período, concepto; separar realizado de proyectado |
| Pagos y pendientes | Obligaciones, vencimientos, pagos y saldo | Proveedor, período, estado; no ejecutar pagos |
| Cheques | Estado, fecha, importe y vencimiento | Período/estado; no cambiar estado al generar |
| Comisiones | Bases e importes según cálculo actual | Distribuidor/responsable, período; sin nuevas fórmulas |
| Costos y gastos | Conceptos e importes autorizados | Período, centro/concepto existente; no inventar clasificación |

Los informes financieros no se vuelven visibles al enólogo/operario por estar en otro espacio. Respetá restricciones en consulta, preview, archivo, gráficos y enlaces; esconder la tarjeta no basta.

## Presentación como tablero de tarjetas

- Categorías principales Red, Bodega, Administración como pestañas o chips, con búsqueda por nombre. No son columnas kanban de estados. Permití vista Lista según `tablero-y-lista.md`.
- Tarjeta: ícono FileBarChart o específico coherente, etiqueta de subcategoría, título claro, explicación breve de qué contiene y acción Generar. Bordes suaves, fondo card, sombra tenue y tokens semánticos, sin colores fijos.
- Grilla de una columna en celular, dos desde 640 px y tres desde 1280 px si hay espacio real. Separación 16 px, interior 20 px; acciones alineadas abajo. No comprimas tres tarjetas en un teléfono.
- Al generar, abrí parámetros: período/fecha de corte y los filtros propios, con alcance visible. No asumas «datos de hoy» en un informe histórico. Recordá filtros en la URL según las rutas reales.
- Mostrá resumen o vista previa si la fuente lo permite; gráficos breves animados siguiendo `graficos.md`, nunca cifras inventadas. Incluí período, unidad, filtros, fecha de generación y fuente/criterio pertinente.
- Tarjetas solo para informes disponibles al rol. Si falta implementar un informe, no muestres Generar operativo ni éxito ficticio: dejalo fuera o rotulalo «Propuesto / pendiente» en la demo aprobada, sin confundirlo con un informe disponible.

## Celular es requisito, no una adaptación posterior

Probá desde 360 y 390 px además de 1280 px. Categorías, búsqueda, Tablero/Lista y Generar deben quedar visibles y utilizables por toque y teclado; controles táctiles de al menos 44 px en este flujo. Nada depende del hover. Los formularios de parámetros usan panel a ancho completo o página legible; botón de confirmación accesible sin tapar campos ni el teclado.

En preview, usá resumen y filas compactas. Una tabla ancha puede desplazarse dentro de su contenedor con indicación clara, no arrastrar toda la página. Conservá filtros al volver, mostrale progreso real y evitá descargas duplicadas por doble toque. Un archivo ancho no reemplaza una lectura útil en teléfono.

## Generación real y formatos

Usá exportadores existentes; acordá con Javier los formatos nuevos. CSV para datos tabulares, PDF para presentación y XLSX si existe soporte o se aprueba. No instales paquetes sin permiso. Cuando se implemente descarga, comprobá el archivo realmente recibido, contenido, filtros, unidades, acentos y permisos en PC y celular; no alcanza un toast.

No declares formato INV listo para presentar sin validar requerimientos vigentes y datos. Una vista resumen no es una declaración oficial. Generar informes es una lectura: no modifica vino, stock, pagos ni facturación. Exportaciones CSV deben neutralizar valores que puedan ejecutar fórmulas sin alterar identificadores; datos privados no se publican mediante enlaces abiertos.

No descargues toda la base ni un histórico ilimitado en el navegador para un gráfico. Reutilizá consultas y límites existentes; si necesita agregación nueva o generación larga, presentá el cambio de alcance y esperá aprobación antes de implementar.

## Verificación y etapas

Primero entregá matriz: informe, disponible/propuesto, fuente confirmada, fórmula, filtros, formatos, roles y pendientes. Mostrá una tarjeta y flujo de generación de cada espacio para aprobación, luego extendé por lotes. Separá migración visual de nuevos informes o cálculos.

Probá fechas de corte, ausencia de datos (no equivale a cero), filtros combinados, sumas/unidades y permisos. Agregá tests de cálculos o filtros nuevos con valores aprobados, no snapshots. Verificá errores de generación, reintento sin pérdida de filtros, archivo recibido y alternativa de lectura en celular. Adjuntá capturas claro/nocturno y matriz final de cobertura. Las fuentes de Lovable muestran diseño, no disponibilidad de informes reales.
