# Presentación de datos y textos

Gráficos en detalle: `migracion-svi` → `graficos.md`. Informes: `informes-por-espacio.md`.

## Elegir la forma

| La pregunta es… | Mostrá |
| --- | --- |
| ¿cuánto hay? | `Kpi` |
| ¿cuál necesito? | lista con búsqueda |
| ¿en qué etapa está cada uno? | tablero |
| ¿cómo cambió? | línea |
| ¿quién más, quién menos? | barras horizontales ordenadas |
| ¿cómo se reparte? | barra apilada, hasta 5 partes |
| ¿el valor exacto? | tabla |

No hagas un gráfico para dos números. Título del gráfico = qué muestra; unidad y período, en la bajada. Siempre con el valor escrito.

## Indicadores

- 2 a 4 por pantalla, con `Kpi`. Más de 4 son una tabla.
- Color solo si hay algo para resolver: `tono={vencido > 0 ? 'peligro' : 'neutro'}`. Un cero no se pinta de verde.
- Si se puede actuar, `href` a la lista ya filtrada, y la cifra coincide con lo que muestra esa lista.
- Variación: verde o rojo según convenga a la bodega, no según suba o baje.
- Cormorant dibuja números de alturas desparejas («1.730.000»). Propuesta para el componente: `lining-nums`. Se comprueba en `/guia-estilos`.

## Formatos

| Dato | Función | Ejemplo |
| --- | --- | --- |
| Plata | `pesos` | $ 1.250.000 |
| Cantidad | `numero` / `cant` | 1.234,5 |
| Vino / uva | `litros` / `kg` | 1.200 L |
| Botellas | `cajas(u, porCaja)` | 6 cj + 2 |
| Fecha | `fecha` | 24/12/2026 |
| Fecha y hora | `fechaLocal` | hora de Argentina |
| Código de la base | `et` | En negociación |

- Falta un formato: agregalo a `lib/format.ts`. `crm/tablero.tsx` tiene uno propio con año de dos dígitos; unificalo al migrarlo.
- Cuidá singular y plural: «1 cheque», no «1 cheques».

## Listas y tablas

- `ListaAdaptable`: tabla desde 768 px, `FilaTarjeta` abajo. En la tarjeta van identidad, un detalle, estado y la cifra que importa.
- Columnas: identidad, atributos, estado, cifras al final. La identidad abre la ficha.
- Hasta 6 o 7 columnas. El resto, en la ficha.
- **Defecto comprobado:** en `.tabla`, el encabezado de las columnas `.num` queda a la **izquierda** y el número a la derecha, porque `.tabla th` pesa más. Se arregla una vez en `globals.css`: `.tabla th.num { text-align: right; }`.
- Un contenedor con desplazamiento horizontal necesita `tabIndex={0}` y nombre accesible.
- Total arriba a la derecha: «3 proveedores · $ 1.730.000», de lo visible.
- CSV: exporta lo filtrado. No cambies nombres ni orden de columnas: puede haber planillas que dependan.
- Consultas con `.limit()`: si se llegó al tope, decilo.

## Chips y búsqueda

`BarraLista` + `Chip`. Cada chip lleva contador; con cero se oculta, salvo que esté activo. Tocar el activo lo quita. Los contadores respetan la búsqueda. Más de 6 opciones: selector.

## Formularios

Etiqueta siempre visible, unidad dentro del campo, ayuda abajo. Obligatorios con `*`. Una columna en celular y en paneles. Con error no se pierde lo cargado y el mensaje aparece en el panel.

## Estados de una pantalla

| Estado | Qué decir |
| --- | --- |
| Vacío de verdad | qué falta y cómo empezar: «Todavía no cargaste proveedores. Creá el primero.» |
| Sin resultados | «Ningún proveedor coincide» + Limpiar |
| Cargando | `EsqueletoPantalla`, con la forma de lo que viene |
| Error de lectura | que no se pudo cargar. **Nunca** lista vacía ni $ 0 |
| Sin permiso | que esa sección no es para su usuario |

Muchas consultas hoy leen solo `data` e ignoran `error`, así que una falla se ve como «no hay nada». Al migrar, leé `error` y tratalo aparte.

## Textos

- Vos: «Buscá», «Elegí», «Revisá».
- Botón = verbo + objeto. El que abre un alta dice «Nuevo…»; el que guarda, «Guardar…» o «Crear…».
- Error = qué pasó + qué hacer. Sin culpar ni mostrar códigos.
- Confirmar lo irreversible: «Vas a anular el pago #12. La deuda vuelve a figurar.»
