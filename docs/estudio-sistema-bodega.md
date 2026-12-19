# Estudio: sistema de bodega (elaboración) y producción para Descomunal

*Análisis previo, sin implementación. Diciembre 2026.*

---

## 1. Resumen y recomendación

**Qué hace falta.** Hoy la app maneja producto terminado: botellas, SKU, stock por distribuidor, insumos y depósitos propios. Lo que se pide es otra capa: el **vino a granel** antes de ser botella. Implica:
- litros que viven en piletas, tanques y barricas;
- que se mueven, se cortan y se dividen;
- que reciben agregados (taninos, maderas, SO₂…);
- que se analizan (pH, alcohol, color…) y se catan;
- que en algún momento se fraccionan en botellas.

Todo eso, con trazabilidad completa: de la botella al vino, y del vino a los insumos con su lote y su pallet.

**Lo que encontré.**
- Los cinco repositorios que mandaste son **apps de cava de botellas** (coleccionistas) o, en el caso de BDA, **de distribución**. Ninguno maneja elaboración: sirven poco para esto.
- Buscando más encontré tres referencias que **sí** son de elaboración:
  - **Vatroom / Cellarhand**: el más completo. Lotes, vasijas, eventos, composición, mapa de tanques y reglas de etiquetado.
  - **Gestor de vinificación** (Symfony, en español): reglas de alertas y de recomendación por etapa, y fichas organolépticas.
  - **Winemaking Calculators**: fórmulas de dosis y cortes, más un "AI Master Blender".
- Los programas comerciales de referencia son **InnoVint**, **vintrace**, **Blended** y **eVins**, todos extranjeros. Para Argentina aparece software local orientado a los formularios del INV.
- Ninguno trae de fábrica la normativa INV actual.

**Recomendación central:**
1. **Un solo sistema con dos módulos**, sobre la misma base que ya tenemos:
   - **Bodega / Elaboración**: granel, vasijas, lotes, movimientos, análisis, cata, terceros, traslados.
   - **Producción / Fraccionamiento**: embotellado, insumos secos con lote y pallet, producto terminado.

   No conviene armar dos sistemas separados, porque la trazabilidad completa exige que la botella apunte al lote de vino y a los lotes de insumos, y eso solo es simple si comparten la base. El módulo de Producción es la evolución natural de lo que ya existe (depósitos, insumos, `registrar_produccion()`).
2. **Mismo principio que ya usa la app para el stock:** nada se "edita", todo es un **movimiento**. El volumen de cada vasija y la composición de cada vino se **calculan** a partir del historial de movimientos. Así la trazabilidad sale sola y se puede reconstruir cualquier fecha.
3. **Las predicciones y sugerencias de cortes son viables, por niveles.**
   - Calcular el resultado químico de un corte y verificar la regla del 85 % del INV es **exacto y barato**: conviene desde el día uno.
   - Sugerir proporciones para llegar a un perfil objetivo es un problema de **optimización** clásico, viable.
   - Predecir sabor u olor, o aprender de "cortes exitosos", **requiere datos que hoy no existen**: hay que empezar a registrar análisis, catas y resultados de forma estructurada para que en 2 o 3 cosechas haya con qué aprender. No hay ningún producto que lo haga de forma confiable sin esos datos.

---

## 2. Qué revisé

### 2.1 Los repositorios que mandaste

| Repo | Qué es | ¿Sirve para elaboración? | Qué rescatar |
|---|---|---|---|
| **cellarboss/cellarboss** (Next.js + Hono, GPL) | Cava personal: vinos, añadas, botellas por ubicación, notas de cata, servidor MCP para consultar con IA. | No: maneja botellas, no granel. | Ubicaciones **jerárquicas** (un "storage" puede estar dentro de otro: nave → fila → estiba), igual a lo que necesitamos para nave → sector → vasija. La idea de **consultar la bodega con IA** (MCP). |
| **SimonCastelli/BDA** (React + Express, JSON en disco) | "Bodega de Amigos": stock de botellas, precios por canal, pedidos, recepción por código de barras, liquidaciones. | No: es de distribución, parecido a lo que ya tenemos (y más simple). | La recepción por código de barras con alta rápida. |
| **the-broke-sommeliers/wine-cellar** (Django) | Cava personal con estanterías, notas de cata y escáner de código de barras. | No. | **Log de eventos por ítem guardado** (alta, baja, movimiento) y estantes con ejes etiquetados (filas y columnas): útil para el mapa de barricas. |
| **jagduvi1/Cellarion** (MongoDB + React, AGPL) | Cava online muy completa: racks con vista 3D, sensores de temperatura y humedad, chat con IA, escaneo de etiquetas. | No: es para coleccionistas. | **Sensores de temperatura y humedad por cava**: aplicable a la sala de barricas y a fermentación. **Nombres de cepas canónicos** (una variedad, varios nombres regionales). |
| **wine-graph/winecellar-webapp** (Java Spring) | Cava con notas de cata y reseñas. | No. | Nada específico. |

### 2.2 Proyectos de elaboración que encontré

| Proyecto | Qué hace | Qué rescatar |
|---|---|---|
| **craigmaas/vatroom (Cellarhand)** — React/TypeScript, 2026, piloto con una bodega real | Producción completa: **lotes** con su historial, **vasijas** (tanque, barrica, grupo de barricas, totes, "virtual") con **tabla de aforo**, **eventos** (trasiego, agregado, análisis, merma, división, corte, prensado, embotellado, traslado), **composición por origen** (variedad, añada, viñedo, región) y **chequeo de etiquetado** (% varietal y de añada, según reglas de EE. UU.). Insumos con lotes, vencimiento y límites legales; órdenes de trabajo; costos por lote; mapa de tanques. | **Es el modelo a seguir.** Un lote dice *qué es*; sus "holds" dicen *dónde está y cuánto*; los eventos son la verdad y el estado se deriva de ellos, lo que además permite trabajar sin señal y sincronizar después. La composición permite verificar el etiquetado: en Argentina sería con la regla del 85 % del INV. |
| **xavzelada/vinification-backend** — Symfony/Postgres, en español | Lote con etapa y ubicación; análisis (tipo, valor, método, laboratorio, fecha de muestra y de resultado); mediciones diarias de densidad y temperatura; **fichas organolépticas** (nariz, boca, color, defectos); **reglas de alerta** (parámetro, operador, valor, período, severidad); **reglas de recomendación** por etapa con producto y dosis sugerida; compatibilidad producto ↔ etapa. | La estructura de **alertas y recomendaciones configurables** por etapa, y la separación entre análisis de laboratorio y mediciones diarias. Conversión de dosis (g/hL ↔ mg/L). |
| **karidasd/winemaking-calculators** — Python/Streamlit, MIT | 19 calculadoras: SO₂, azúcar y alcohol, acidez, nutrientes, **cortes (cuadrado de Pearson)**, clarificantes, estabilización por frío, **maderas alternativas (chips, cubos, duelas)**, embotellado. Predictor de curva de fermentación (regresión) y "AI Master Blender" con un LLM. | Fórmulas validadas para dosis y cortes. Confirma que la predicción de fermentación con datos de densidad es simple y útil. El "Master Blender" con LLM es un asistente, no un predictor confiable. |
| **Gaoj-dev/winery** (módulo de Odoo, en español) | Embrionario: viticultores, parcelas, variedades, pesadas, tanques y tipos de tanque. | Confirma que la recepción de uva (pesada → parcela → variedad) es el comienzo natural de la trazabilidad. |
| **shenry/crushlogic** (Ruby, 2008) | Gestión de vendimia, abandonado. | Solo como antecedente. |

### 2.3 Programas comerciales (referencia)

- **InnoVint**, **vintrace** y **Blended**: el estándar en EE. UU. y Australia. Cubren cosecha, gestión de bodega, lotes, órdenes de trabajo, composición, costos por lote y cumplimiento normativo de sus países. Cobran por suscripción (vintrace se publica desde unos USD 95 por mes).
- **eVins** y otros europeos: trazabilidad de la uva a la botella.
- **En Argentina** hay desarrollos locales orientados a lo que exige el INV: remitos de recepción de uva, emisión de CIU, informes de descube y trazabilidad por lote.
- **Conclusión:** la lógica de fondo es la misma en todos (lote, vasija, evento, composición, análisis). La diferencia está en la **normativa local** y en la integración con el resto del negocio, que en nuestro caso ya está hecha: precios, distribuidores, stock de la red, cuenta corriente.

---

## 3. Los conceptos de fondo (el modelo mental)

La clave es separar cinco cosas que en una planilla suelen mezclarse.

### 3.1 Vasija = "depósito" identificado
Pileta, tanque de acero, barrica, bin, cisterna, tote, damajuana. Cada una tiene:
- **código único** visible y con **QR** pegado (por ejemplo `P-12`, `T-03`, `B-0457`);
- tipo, material (acero, epoxi, cemento, roble), **capacidad** y **tabla de aforo** (altura en cm → litros), para medir con varilla;
- ubicación jerárquica (nave → sector → fila → posición) y estado (limpia, sucia, sulfitada, en uso, fuera de servicio);
- las **barricas** son además un **activo**: tonelería, origen del roble (francés o americano), tostado, año, cantidad de usos y vinos que contuvo. Una barrica de cuarto uso ya no aporta lo mismo que una nueva.
- **grupo de barricas** (vasija "virtual"): 40 barricas con el mismo vino se manejan como una unidad para no cargar 40 movimientos.

### 3.2 Lote de vino = "qué es el vino"
- Código (por ejemplo `MAL25-VU-003`), cosecha, color, etapa (mosto, fermentación, maloláctica, crianza, estabilización, listo para embotellar), propietario (**propio o de un tercero**) y tipificación o destino.
- **Un lote puede estar en varias vasijas a la vez**: 100.000 L repartidos en 3 piletas siguen siendo un solo lote.
- **Composición de origen:** porcentaje por variedad, cosecha, finca o parcela, zona e IG/DOC, calculada a partir de lo que entró. Es lo que permite saber si el vino se puede etiquetar como varietal.

### 3.3 Movimiento = "lo que pasó"
Todo cambio es un movimiento con fecha, autor y motivo. Nada se borra: los errores se corrigen con un movimiento inverso, igual que el stock actual.

| Movimiento | Efecto |
|---|---|
| Recepción de uva / mosto | Crea o alimenta un lote: kilos, variedad, parcela, °Brix, CIU. |
| Encubado, descube, prensado | Cambia la etapa y el volumen (rendimiento kg → L). |
| **Trasiego** | Mismo lote, cambia de vasija; puede haber merma (borras). |
| **Corte (unión)** | Dos o más lotes forman **un lote nuevo**; los originales quedan cerrados o con saldo. |
| **División** | Un lote se separa en dos. Por ejemplo, la pileta 7 resultó mejor y se aparta como "Reserva". |
| **Agregado** | Insumo enológico con su **lote de insumo** y dosis (g/hL), cantidad consumida y responsable. |
| **Contacto con madera** | Chips o duelas: alta (dosis, tipo, tostado) y retiro (días de contacto); o el paso a barrica. |
| Análisis / medición | No cambia volumen; queda asociado al lote y a la vasija de la muestra. |
| Merma / ajuste | Evaporación, borras, derrame; con motivo. |
| Filtrado, estabilización | Operaciones con insumos (placas, bentonita…) y posible merma. |
| **Embotellado** | Litros del lote → unidades de un **producto (SKU)** con **lote de embotellado** y consumo de insumos secos por lote. |
| **Traslado** entrante o saliente | Entra o sale vino a granel de la bodega, con documentación (ver sección 6). |
| Cambio de propiedad | El vino de un tercero pasa a ser nuestro, o al revés, sin moverse físicamente. |

### 3.4 Análisis y cata = "cómo es el vino"
- **Análisis de laboratorio:** número de análisis, laboratorio (propio, externo o INV), fecha de muestra y de resultado, y vasija o lote muestreado. Parámetros configurables:
  - alcohol (% v/v), azúcares reductores (g/L), acidez total y volátil (g/L);
  - pH, SO₂ libre y total (mg/L);
  - densidad, extracto seco, ácido málico y láctico;
  - **intensidad colorante** (A420 + A520 + A620), **tonalidad** (A420/A520), índice de polifenoles totales, antocianos;
  - turbidez, estabilidad proteica y tartárica.
- **Mediciones diarias:** densidad y temperatura durante la fermentación, cargadas desde el celular.
- **Ficha de cata:** vista (color, intensidad, limpidez), nariz (intensidad, descriptores de una rueda de aromas acordada), boca (dulzor, acidez, taninos, cuerpo, persistencia, equilibrio), defectos, puntaje y comentario. Con **escalas fijas** (por ejemplo de 1 a 5): si cada uno escribe texto libre, los datos no sirven para comparar ni para aprender.
  - *A confirmar:* entendí "cabeza" como **cuerpo / estructura**. Si se refiere a otra cosa (por ejemplo "cabeza" de destilación o un término interno), lo ajustamos.
- **Tipificación:** perfil objetivo de cada vino o producto ("Traje Negro Malbec"). Combina rangos de análisis (alcohol 13,8–14,3; pH 3,55–3,70; IC mínimo…) y descriptores sensoriales esperados. Sirve para **comparar cada lote contra su objetivo** y para el optimizador de cortes.

### 3.5 Insumos con lote = "con qué se hizo"
- **Secos:** botellas, tapones o corchos, cápsulas, etiquetas, cajas. En la recepción se registran proveedor, remito, **número de lote del fabricante, fecha de fabricación, número de pallet**, cantidad y vencimiento si corresponde.
- **Enológicos:** levaduras, enzimas, nutrientes, taninos, bentonita, metabisulfito, ácidos, gomas, clarificantes. Mismos datos, más vencimiento y **límite legal de uso** cuando exista.
- **Maderas:** barricas (activo, ver 3.1), chips, cubos y duelas (consumibles por dosis y tiempo de contacto).
- **Consumo por lote:** cada agregado y cada embotellado registra **qué lote de insumo** se usó. Así se responde en las dos direcciones:
  - *"¿Qué botellas salieron con el pallet 4471 de vidrio defectuoso?"*
  - *"¿Con qué insumos se hizo la botella con lote de embotellado L-260412?"*

---

## 4. Ejemplos concretos

### 4.1 Agregar taninos a 100.000 L
- **Movimiento:** Agregado sobre el lote `MAL25-VU-003`, que está en las piletas P-12 y P-13.
- **Dosis:** 10 g/hL × 1.000 hL = **10 kg** del tanino "X", lote del fabricante T-2291 (sale de su stock).
- **Volumen:** no cambia de forma apreciable. **El vino sigue siendo el mismo lote**: el agregado queda en su historial.
- **Cuándo pasa a ser "otro vino":**
  - **Por composición** (siempre automático): un corte o una división crean un **lote nuevo**.
  - **Por decisión** (del enólogo): cambia la tipificación o el destino; por ejemplo, de "Malbec base" a "Malbec Reserva". Se registra como cambio de tipificación, o como división si solo una parte cambia de destino.

  Así, el historial de un lote nunca se mezcla con el de otro.

### 4.2 Corte: Malbec + Cabernet → bivarietal o blend

| Lote | Litros | Alcohol | Acidez total | pH | IC |
|---|---|---|---|---|---|
| A · Malbec 2025 | 60.000 | 14,2 % | 5,6 g/L | 3,65 | 12 |
| B · Cabernet Sauvignon 2025 | 40.000 | 13,6 % | 6,2 g/L | 3,55 | 14 |
| **C · Corte (calculado)** | **100.000** | **13,96 %** | **5,84 g/L** | **≈ 3,61** | **≈ 12,8** |

**Cálculo:**
- Volumen, alcohol, acidez, azúcar y extracto se calculan **ponderando por volumen**; son lineales y exactos a efectos prácticos.
- El **pH no es lineal**: se estima promediando la concentración de H⁺ y se marca como "estimado", porque la capacidad buffer real del vino lo modifica.
- El color se aproxima.
- Lo sensorial no se calcula: se cata.

**Composición del lote C:** 60 % Malbec, 40 % Cabernet Sauvignon.
- No puede etiquetarse "Malbec": no llega al 85 %.
- **Sí puede etiquetarse "Malbec – Cabernet Sauvignon"**: las variedades citadas suman 100 % (≥ 85 %) y se nombran en orden decreciente.
- Si fuera 87.000 L de Malbec + 13.000 L de Cabernet, **sí** podría ir como varietal Malbec.
- El sistema haría este chequeo automáticamente con la regla vigente del INV (ver sección 6).

**La composición es recursiva:** si A ya era 90 % Malbec y 10 % Merlot, C queda 54 % Malbec, 6 % Merlot y 40 % Cabernet. Por eso la composición se guarda como "componentes de origen" y se propaga en cada corte, en lugar de anotar solo el nombre del vino.

**Mismo cálculo para añada y origen:** el sistema verifica si se puede declarar la cosecha 2025 y la indicación geográfica.

### 4.3 Vino de un tercero elaborado en nuestra bodega
- El lote tiene **propietario: Bodega X**. Ocupa nuestras vasijas y consume nuestros insumos, que se le facturan como servicio.
- **No se puede cortar con vino propio** salvo que antes se registre un **cambio de propiedad**. Si no, la trazabilidad y lo declarado al INV quedan inconsistentes.
- Los informes de existencias se pueden pedir "solo lo nuestro", "solo de terceros" o "todo lo que hay en la bodega".

---

## 5. Cuándo y cómo se mueve el vino (operación diaria)

- **Lo que dispara cada movimiento es una decisión técnica** del enólogo, según etapa, análisis y cata. Ejemplos:
  - descubar al llegar a cierta densidad;
  - trasegar para separar borras después de la fermentación o la clarificación;
  - separar una pileta cuando la cata o el análisis la distinguen;
  - rellenar barricas cada X días;
  - cortar cuando se arma el producto.

  **El sistema no decide**: avisa, sugiere y registra.
- **Órdenes de trabajo:**
  1. El enólogo planifica, por ejemplo: "Trasegar P-12 → P-15, 98 hL" o "Agregar 20 g/hL de tanino X a T-03".
  2. El operario la ve en el celular, **escanea el QR de la vasija**, carga lo real (litros medidos con varilla, lote del insumo usado) y la cierra.
  3. Al cerrarse, se generan los movimientos.

  Así lo planificado y lo hecho quedan separados, y las diferencias se ven.
- **Alertas configurables:**
  - fermentación detenida (la densidad no baja en 48 h);
  - SO₂ libre bajo o volátil alta;
  - temperatura fuera de rango;
  - barricas sin rellenar en X días;
  - análisis vencido para despachar;
  - insumo por vencer o bajo punto de pedido.
- **Balance de volumen:** en cada trasiego, lo que sale debe ser igual a lo que entra más la merma. Las diferencias grandes piden un motivo. En cualquier momento, la suma de las vasijas tiene que coincidir con la existencia declarada.
- **Medición:** con la tabla de aforo de cada vasija, el operario carga "altura libre 85 cm" y el sistema calcula los litros.

---

## 6. Normativa argentina (INV) que condiciona el diseño

> Son puntos a confirmar con el responsable de trámites INV o el enólogo: la normativa cambió en 2023–2025.

- **Declaraciones juradas online de bodegas:** la Res. INV 10/2023 homologó el sistema online, con un **Módulo de Movimientos Internos** que reemplazó al formulario MV‑01/C. Nuestro sistema debería generar los mismos datos y un resumen listo para cargar.
- **Traslados de vino a granel:** la **Res. INV 33/2025** eliminó el **certificado de tránsito** en papel. Ahora el remitente informa el traslado **digitalmente con una declaración jurada al inicio del movimiento**: volumen, producto, estado, entre otros datos.
- **Cambio de propiedad:** la Res. 25/2025 modificó la DJ de movimientos internos para los **cambios de propiedad**, que es el caso de vinos de terceros.
- **Etiquetado:** la **Res. INV 37/2025** aprueba el **Digesto normativo** del INV, vigente desde el 1 de enero de 2026; su **Anexo D** regula el etiquetado.
  - Para nombrar **una variedad**, el vino debe tener **al menos 85 %** de esa variedad.
  - En **cortes de dos o tres variedades**, las citadas deben sumar **al menos 85 %** y nombrarse **en orden decreciente**. Si una participa con **menos del 10 %**, se indica su porcentaje.
  - Para citar la **añada**, al menos **85 %** debe provenir de esa vendimia.
  - Si se nombran variedades de un corte de más de tres, deben citarse **todas**.
- **Recepción de uva:** CIU por cada ingreso (variedad, origen, kilos), informes de descube y rendimiento, declaraciones de cosecha y elaboración, y de existencias.
- **Análisis de libre circulación / exportación:** para despachar hace falta el análisis correspondiente. El sistema debería **bloquear o avisar** si un lote se quiere trasladar o embotellar sin análisis vigente.
- **Integración:** no encontré una API pública del INV. Lo realista es que el sistema **genere los datos y reportes en el formato de cada DJ** para cargarlos en el sistema del INV, y guarde el número de trámite que devuelve.
- **Inocuidad (HACCP):** la guía de la OIV (Res. OIV-OENO 630-2020) arma la inocuidad en tres capas: **prerrequisitos** de higiene (limpieza de vasijas y equipos, agua, plagas, capacitación, mantenimiento), **puntos críticos de control** con límite y acción correctiva, y **preparación** (trazabilidad, retiro y comunicación). El sistema debería guardar la evidencia: cada control con valor, si cumple, la acción correctiva y el responsable; un punto crítico fuera de límite sin acción cerrada **bloquea el lote**. Suma también el procedimiento de **retiro** (desde cualquier lote: lotes afectados, cajas por cliente, contactos) con un simulacro por temporada, y la marca de **alérgenos** de los clarificantes (caseína, clara de huevo, lisozima) que pasa del insumo al lote y a la botella.

Datos de un **traslado** (entrante o saliente):
- número propio y número de DJ / trámite INV;
- fecha y hora;
- origen y destino, con su número de inscripción INV;
- producto y lote, volumen y graduación, con el análisis que lo ampara;
- **fletero o transportista** (razón social, CUIT), **chofer**, **patente** de camión y cisterna, **precintos**;
- vasijas de carga y descarga, propietario, remito, y observaciones o diferencias al recibir.

---

## 7. ¿Un sistema o dos?

| Opción | A favor | En contra |
|---|---|---|
| **Dos sistemas separados** (bodega y producción/comercial) | Cada uno más chico; se podría comprar uno hecho. | La trazabilidad botella → vino → insumo cruza los dos y se rompe en la integración. Doble carga de productos, insumos y depósitos. |
| **Uno, con módulos (recomendado)** | Una sola base: el embotellado conecta el lote de vino con el producto que ya vendemos y con el stock de la red. Ya existen depósitos, insumos, producción, usuarios, permisos, auditoría y avisos. | Más grande. Hay que diseñar bien los permisos: el operario de bodega no tiene que ver precios ni la cuenta corriente. |

La línea divisoria entre los módulos:
- **Bodega / Elaboración** trabaja en **litros y lotes de granel**.
- **Producción / Fraccionamiento** convierte litros en **unidades de producto** (el SKU que ya existe) e insumos secos en botellas terminadas.

A partir del embotellado, todo sigue como hoy: stock en depósito, pedidos, distribuidores. Lo único nuevo es que cada partida de botellas tiene un **lote de embotellado** rastreable hacia atrás.

Roles nuevos a sumar: enólogo, operario de bodega y laboratorio (y quizá "tercero", para que un cliente de elaboración vea solo su vino).

---

## 8. Modelo de datos propuesto (alto nivel)

Mismo estilo que la app actual: tablas con RLS, movimientos inmutables escritos solo por funciones y saldos calculados.

**Estructura**
- `naves_sectores`: ubicación jerárquica.
- `vasijas`: código, QR, tipo, material, capacidad, tabla de aforo, ubicación, estado.
- `barricas`: datos de activo (tonelería, roble, tostado, año, usos).
- `grupos_vasijas`: barricas agrupadas.

**Vino a granel**
- `lotes_granel`: código, cosecha, color, etapa, propietario, tipificación, estado.
- `lote_componentes`: composición de origen (variedad, cosecha, finca o parcela, IG, % o litros). Calculada, no editable.
- `movimientos_granel`: tipo, fecha, lote, vasija de origen y destino, litros, merma, motivo, orden de trabajo, autor.
  - El **saldo por vasija y lote** es la suma de movimientos, igual que el stock actual.
  - Los cortes y divisiones enlazan lotes de origen y destino (`movimiento_lotes`), y eso da el **árbol genealógico**.

**Calidad**
- `analisis` (número, laboratorio, fechas, lote o vasija) con `analisis_valores` (parámetro, valor, unidad, método).
- `parametros_analisis`: configurable; ya cargado con los habituales.
- `mediciones_fermentacion`: densidad y temperatura diarias.
- `catas`: ficha con escalas fijas y descriptores de un catálogo.
- `tipificaciones`: perfil objetivo, con rangos y descriptores, por producto o estilo.

**Insumos y agregados**
- `lotes_insumo`: insumo, proveedor, remito, lote del fabricante, fecha de fabricación, **pallet**, vencimiento, cantidad. Extiende los insumos que ya existen.
- `agregados`: movimiento de granel × lote de insumo, con dosis (g/hL, mg/L, mL/hL), cantidad total y momento de etapa.
- `contacto_madera`: chips o duelas, con alta y retiro.

**Producción**
- `embotellados`: lote de granel → producto SKU, litros usados, unidades obtenidas, merma, **lote de embotellado**, consumo de cada lote de insumo seco; entra al stock del depósito actual.

**Terceros y traslados**
- `propietarios`: nosotros o terceros.
- `traslados`: número, DJ INV, origen y destino, fletero, chofer, patente, precintos, análisis, estado.
- `cambios_propiedad`.

**Operación**
- `ordenes_trabajo` (planificado vs. realizado).
- `reglas_alerta` (parámetro, operador, umbral, etapa, severidad); se suman a `v_alertas`, como las del CRM.
- `cortes_simulados`: borradores de corte con su predicción, para comparar contra el resultado real.

---

## 9. Predicciones y sugerencias de cortes

**Nivel 1: calculadora de corte. Exacto, recomendado desde el inicio**
- Elegís lotes y litros (o porcentajes) y el sistema muestra:
  - volumen final;
  - análisis estimado (lineal para alcohol, acidez, azúcar y extracto; estimado para pH y color);
  - composición de origen;
  - **chequeo de etiquetado INV** (varietal, bivarietal, orden de mención, añada, IG);
  - costo por litro del corte.
- Se guarda como "corte simulado". Si se ejecuta, se compara la predicción con el análisis real.

**Nivel 2: optimizador hacia una tipificación. Viable**
- Dado un perfil objetivo (por ejemplo "Traje Negro Malbec": alcohol 13,8–14,3, pH ≤ 3,70, IC ≥ 12, Malbec ≥ 85 %) y los lotes disponibles con sus análisis y litros, se resuelve un **programa lineal**: qué proporciones cumplen los rangos con, por ejemplo, el menor costo o usando primero los lotes más viejos.
- Para dos lotes es el clásico cuadrado de Pearson; para varios, un optimizador estándar.
- **Limitación:** solo optimiza lo **medible**. El enólogo cata las 2 o 3 mejores propuestas.

**Nivel 3: aprender de cortes exitosos. Requiere datos, a mediano plazo**
- Para "sugerir mezclas según otras mezclas exitosas" el sistema necesita, por cada corte histórico: composición, análisis, **cata con escalas fijas** y algún **resultado** (puntaje, aprobación del enólogo, ventas o rotación del producto, que ya tenemos en la app).
- Con decenas o cientos de cortes registrados se puede:
  - buscar **cortes similares** ("los más parecidos a este tuvieron 4,2/5 en estructura");
  - estimar el puntaje esperado;
  - detectar qué parámetros pesan más en lo que le gusta al consumidor o al enólogo.
- Un **asistente con IA** (como el MCP de CellarBoss o el chat de Cellarion) puede explicar y proponer **usando nuestros datos**. No reemplaza la cata.
- **Hoy no hay ningún producto que prediga olor y sabor de forma confiable** a partir de análisis. Por eso, lo importante ahora es **empezar a registrar bien** desde la primera cosecha que entre al sistema.

**Cómo se vería en la práctica (el Colab de la Universidad de Delaware)**

El cuaderno *Exploratory Analysis of Wine Types and Quality* hace un análisis exploratorio sobre el dataset Wine Quality de la UCI: 6.497 vinos (1.599 tintos y 4.898 blancos), 11 parámetros químicos y un puntaje de 0 a 10 dado por catadores. Lo que muestra:

1. **Estadística descriptiva** por tipo de vino y por nivel de calidad (bajo 3–5, medio 6–7, alto 8–9).
2. **Pruebas estadísticas (ANOVA):** el **alcohol** cambia de forma muy significativa entre niveles de calidad (p ≈ 10⁻²⁶⁶), mientras que el **pH no** (p ≈ 0,29). Es decir: en esos vinos, el pH no explica la calidad y el alcohol sí.
3. **Correlaciones y gráficos:** los vinos mejor puntuados tienen **más alcohol** y **menos acidez volátil** y **menos SO₂ total**. La densidad baja cuando sube el alcohol.

Aplicado a Descomunal, el mismo análisis con **nuestros propios datos** respondería preguntas como:
- "¿Qué parámetros separan a los lotes que el enólogo aprueba como Reserva de los que van a la línea base?"
- "¿Qué rangos de alcohol, volátil e IC tienen los lotes con mejor cata?"
- "¿Qué rasgos tienen los vinos que más rotan en los distribuidores?" Este dato ya lo tenemos en la app: ventas y rotación por producto.

De ahí sale, **con datos y no por intuición**, el perfil objetivo de cada tipificación, que es justo lo que usa el optimizador del nivel 2. Y el modelo del nivel 3 es el paso siguiente del mismo cuaderno: entrenar un clasificador o una regresión que, dado el análisis estimado de un **corte simulado**, diga "parecido a los Reserva" o "puntaje esperado 4,1/5".

**El segundo Colab (*Predicting Wine Types*)** da el paso de modelar:
- Con los mismos 11 análisis, entrena una **regresión logística** que predice si un vino es **tinto o blanco**.
- Pipeline: separa datos de entrenamiento y de prueba, escala las variables, entrena y evalúa con exactitud, F1 y curva ROC.
- Acierta el **99,2 %**.
- Con *feature importance*, muestra **qué variables decidieron**: densidad, SO₂ total y azúcar residual.

Llevado a la bodega, la misma técnica sirve para **clasificar un lote o un corte simulado según tipificación**. Por ejemplo: "¿este lote encaja en Traje Negro Reserva o en la línea Brizz?", o "¿lo aprobaría el enólogo?". El modelo también **explica en qué se basó** ("lo ubica como Reserva por el IC y la volátil baja"), lo que ayuda a que el enólogo confíe en la sugerencia o la descarte.

**Advertencia honesta:** distinguir tinto de blanco es fácil, porque la química es muy distinta. Distinguir calidades o estilos dentro de los tintos es bastante más difícil, y ahí el modelo acierta menos. Por eso sirve como **ayuda para filtrar y ordenar opciones**, no como reemplazo de la cata.

**Requisitos para que funcione:**
- análisis cargados como números, siempre con los mismos parámetros y unidades;
- cata con escalas fijas;
- un resultado por lote: puntaje, decisión del enólogo o desempeño comercial.

Con 2 o 3 cosechas registradas así ya se puede hacer este análisis. Hasta entonces, se puede **practicar con el dataset de la UCI** para dejar armado el circuito.

**Otras predicciones útiles y simples:**
- **curva de fermentación**: con 3 o 4 días de densidad se estima cuándo termina y se avisa si se está deteniendo;
- **evolución de SO₂ libre** para planificar correcciones;
- **mermas esperadas** en crianza por tipo de vasija.

---

## 10. Plan por fases (propuesta)

| Fase | Alcance | Por qué en este orden |
|---|---|---|
| **0 · Definiciones** (sin código) | Nomenclatura de vasijas y lotes; relevamiento de vasijas con capacidad y aforo; lista de análisis que se hacen hoy y dónde; ficha de cata estándar; cómo se carga hoy cada DJ del INV; quién carga cada cosa y desde qué dispositivo; si elaboramos para terceros o nos elaboran. | Sin esto, cualquier sistema se adapta mal. |
| **1 · Bodega básica** | Vasijas con QR, lotes de granel, movimientos (trasiego, corte, división, merma, ajuste), composición automática, mapa de la bodega, existencias por vasija y por lote, análisis y catas. | Es el corazón: todo lo demás se apoya acá. |
| **2 · Insumos con lote** | Recepción con lote, pallet, fecha de fabricación y vencimiento; agregados con dosis y consumo por lote; maderas (barricas como activo, chips y duelas). | Da la trazabilidad de insumos. |
| **3 · Embotellado y trazabilidad total** | Embotellado: lote de granel + lotes de insumos → SKU con lote de embotellado, conectado al stock actual. Consulta de trazabilidad en las dos direcciones. | Une la bodega con lo que ya vendemos. |
| **4 · Terceros y traslados** | Propietarios, cambios de propiedad, traslados con fletero, patente y precintos, datos para las DJ del INV, análisis de libre circulación. | Regulatorio y comercial. |
| **5 · Calidad e inteligencia** | Calculadora de cortes con chequeo INV, tipificaciones, optimizador, reglas de alertas y recomendaciones, curva de fermentación. | Se apoya en los datos de las fases 1 a 3. |
| **6 · Cosecha y campo** | Recepción de uva (pesadas, CIU, °Brix), fincas y parcelas, rendimiento. App de celular para operarios que funcione sin señal. | Completa la trazabilidad desde el viñedo. |
| **7 · Aprendizaje** | Cortes similares, puntaje esperado, asistente con IA sobre los datos propios. | Cuando haya 2 o 3 cosechas registradas. |

Cada fase se publicaría en producción como hasta ahora (PR, pruebas, migraciones aditivas), sin afectar lo que ya funciona.

---

## 11. Riesgos y decisiones abiertas

1. **Carga en la bodega.** Si los operarios no cargan en el momento, el sistema miente. Hace falta una pantalla simple para el celular, con QR, y posiblemente que funcione sin señal en la nave.
2. **Precisión de volúmenes.** Sin tablas de aforo, los litros son estimados. Conviene relevarlas en la fase 0.
3. **Una sola base en producción.** El módulo nuevo se construye en paralelo, con tablas nuevas, sin tocar lo existente; se puede probar con una pileta o una cosecha piloto.
4. **INV.** Sin API pública, la integración es "generar los datos para cargar". Hay que validar con quien hace hoy los trámites.
5. **Alcance real.** ¿Descomunal elabora su vino, compra vino a granel, o ambas? ¿Elabora para terceros? Esto define si la fase 4 es prioritaria.
6. **Comprar o construir.** Un InnoVint o vintrace resuelve la elaboración, pero no el INV ni la integración con la red comercial que ya tenemos. Construirlo sobre nuestra app tiene sentido justamente por esa integración.

---

## 12. Preguntas para avanzar

1. ¿Cuántas vasijas hay aproximadamente (piletas, tanques, barricas) y en cuántas naves o bodegas?
2. ¿La elaboración es propia, en bodega de terceros, o ambas? ¿Recibimos vino de terceros para elaborar o guardar?
3. ¿Qué análisis se hacen hoy, en qué laboratorio, y cómo llegan los resultados (PDF, planilla)?
4. ¿Hay una ficha de cata en uso? ¿Qué significa "cabeza" en su vocabulario?
5. ¿Quién hace hoy las DJ del INV y con qué sistema?
6. ¿Quién cargaría en bodega: el enólogo, operarios, ambos? ¿Hay wifi en las naves?
7. ¿Por dónde querés arrancar: la fase 1 completa, o primero la trazabilidad de insumos secos (fase 2), que es más chica y se apoya en lo que ya existe?

---

## 13. Datasets públicos revisados

| Dataset | Qué trae | ¿Sirve? |
|---|---|---|
| **LagarLab Open Oenology Dataset 2026** (Hugging Face, CC BY 4.0) | Tres tablas chicas, con valores de referencia de un simulador educativo: **12 terruños** (Agrelo, Gualtallary, Luján, Cafayate, Río Negro, Burdeos, Borgoña, Rioja…) con °Brix, acidez total y pH iniciales del mosto, potencial de fruta, taninos y mineralidad (0–10) y suelo; **calendario de vendimia** de 22 registros; **4 levaduras** comerciales (EC‑1118, D254, QA23, BM45) con factor de conversión azúcar → alcohol, tolerancia alcohólica, temperatura óptima y demanda de nitrógeno; y **3 límites OIV / INV** (SO₂ total máx. 150 mg/L en tinto seco, acidez volátil máx. 1,2 g/L, alcohol mínimo 7 % v/v). | **Como datos de referencia, sí**: precargar el catálogo de levaduras (el factor de conversión permite estimar el alcohol final desde el °Brix), los límites legales como reglas de alerta, y los rangos de mosto como punto de partida de las tipificaciones. **Para predecir cortes, no**: son 12 filas, no tiene cortes ni resultados de cata, y los puntajes 0–10 son estimaciones del simulador, no mediciones. Los límites hay que validarlos contra la normativa vigente, como el propio dataset aclara. |
| **chipbennett/oenology** (GitHub) | Un tema de WordPress que se llama "Oenology". | No tiene relación con enología. |
| *Referencia adicional:* **Wine Quality (UCI)** | Unos 6.500 vinos portugueses con 11 análisis fisicoquímicos (acidez fija y volátil, azúcar residual, SO₂ libre y total, densidad, pH, sulfatos, alcohol…) y un puntaje sensorial. | Es el dataset público clásico para entrenar **análisis → calidad percibida**. Sirve para prototipar el nivel 3 de predicción (sección 9) antes de tener datos propios, sabiendo que son otros vinos y otro estilo. |

**Conclusión:** no existe un dataset público de **cortes con su resultado**, que es lo que haría falta para "sugerir mezclas según mezclas exitosas". Ese dataset lo vamos a tener que generar nosotros, registrando cada corte con su composición, análisis y cata. Los datasets públicos sirven para precargar catálogos y límites y para probar modelos.

---

### Fuentes

- Repositorios revisados (código clonado y leído): [cellarboss/cellarboss](https://github.com/cellarboss/cellarboss), [SimonCastelli/BDA](https://github.com/SimonCastelli/BDA), [the-broke-sommeliers/wine-cellar](https://github.com/the-broke-sommeliers/wine-cellar), [jagduvi1/Cellarion](https://github.com/jagduvi1/Cellarion), [wine-graph/winecellar-webapp](https://github.com/wine-graph/winecellar-webapp), [craigmaas/vatroom](https://github.com/craigmaas/vatroom), [xavzelada/vinification-backend](https://github.com/xavzelada/vinification-backend), [karidasd/winemaking-calculators](https://github.com/karidasd/winemaking-calculators), [Gaoj-dev/winery](https://github.com/Gaoj-dev/winery), [shenry/crushlogic](https://github.com/shenry/crushlogic).
- INV, traslados y DJ: [Res. 33/2025](https://www.argentina.gob.ar/normativa/nacional/norma-418055/texto), [nota Infobae sobre traslados sin certificado en papel](https://www.infobae.com/movant/2025/09/30/la-cadena-del-vino-suma-eficiencia-traslados-internos-sin-certificados-en-papel/), [Blog del Contador: eliminación del certificado de tránsito](https://siap.blogdelcontador.com.ar/novedades/el-inv-elimina-el-certificado-de-transito-para-traslados-de-vinos-a-granel/), [Res. 10/2023 (CIRA)](https://www.cira.org.ar/es/servicios/normativas-servicios/resolucion/resolucion-10-2023-2), [Boletín Oficial, Res. 25/2025](https://www.boletinoficial.gob.ar/detalleAviso/primera/325283/20250514).
- INV, etiquetado: [Etiquetado de productos vitivinícolas (INV)](https://www.argentina.gob.ar/inv/etiquetado-de-productos-vitivinicolas), [Res. 37/2025](https://www.argentina.gob.ar/normativa/nacional/norma-419909/texto), [Exigencias para el etiquetado de productos vínicos](https://www.argentina.gob.ar/sites/default/files/exigencias_para_el_etiquetado_de_productos_vinicos.pdf), [Estudio de varietalidad del INV](https://argentina.gob.ar/sites/default/files/2021/04/varietalidad_etiquetado_inv_publicacion.pdf).
- Inocuidad: [OIV, guía de peligros y puntos críticos de control en la industria del vino (OIV-OENO 630-2020)](https://www.oiv.int/node/2768), [OIV, código de buenas prácticas de clarificación con caseína y clara de huevo](https://www.oiv.int/node/3247), [Publicación de la Res. INV 37/2025 en el Boletín Oficial](https://www.boletinoficial.gob.ar/detalleAviso/primera/334163/20251107).
- Datasets: [LagarLab Open Oenology Dataset 2026](https://huggingface.co/datasets/lagarlab/oenology-dataset-2026) (descargado y leído), [chipbennett/oenology](https://github.com/chipbennett/oenology).
- Software comercial: [InnoVint en Capterra](https://www.capterra.com/p/144038/InnoVint/), [vintrace vs InnoVint](https://www.capterra.com/compare/130918-144038/vintrace-vs-InnoVint), [vintrace en Software Advice](https://www.softwareadvice.com/winery/vintrace-profile/), [comparador de software para bodegas](https://www.softwaredoit.es/software-industrial/software-bodegas.html), [software de trazabilidad para bodegas en Cuyo (Diario de Cuyo)](https://www.diariodecuyo.com.ar/noticias/sistema-de-trazabilidad-para-la-cadena-de-valor-vinicola-603986.html).
