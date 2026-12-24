# De lo viejo a lo nuevo

Equivalencias de **estructura**. Las de color están en `migracion-svi` → `equivalencias.md`. Los componentes viejos no se borran hasta que nadie los use.

| Viejo | Nuevo | Cuidado |
| --- | --- | --- |
| `PageHeader titulo sub acciones` | `Encabezado sobre titulo bajada acciones` | sumar `sobre` |
| `Stat label valor detalle tono` | `Kpi etiqueta valor detalle tono` | `alerta` de `Stat` es **rojo** → `peligro`. `valor` es texto |
| `Badge estado={x}` | `Insignia tono={tonoEstado(x)}` | |
| `Badge tono="verde"` | `Insignia tono="ok"` | rojo→peligro, ambar→alerta, azul→info, gris→neutro |
| `Card titulo` | `Panel titulo bajada accion` | `Card` acepta `id`: revisá si algo enlaza a `#…` |
| `Tabla` | `ListaAdaptable tabla tarjetas vacio` | escribir la versión celular |
| `Filtros` | `BarraLista` + `Chip` | mantener compatibilidad de parámetros |
| `Vacio` de `ui` (hijos) | `Vacio titulo texto` de `svi/pagina` | mismo nombre, otro componente |
| `Campo label` de `ui` | `Campo etiqueta` de `svi/hoja` | los `name=` no cambian |
| `Enviar` | `EnviarSvi` | conservar la confirmación si la tenía |
| `.btn` / `.btn-sec` | `BOTON.primario` / `BOTON.borde` | |
| Alta al pie de la página | `Hoja` con `?nuevo=1` | ver abajo |

`Aviso` y `ExportarCSV` se siguen usando. No mezcles juegos en una pantalla: o queda como estaba o pasa entera.

## Pasar un alta al panel

Si el servidor vuelve con error a la ruta limpia (`/proveedores?error=…`), el panel no estaría abierto y se perdería lo cargado. Reabrilo sin tocar `acciones.ts`:

```tsx
const alta = sp.nuevo === '1' || !!sp.error;
{!alta && !elegido && <Aviso sp={sp} />}   // con panel abierto, el aviso lo muestra la Hoja
```

Comprobá antes **qué acciones** vuelven a esa ruta con error: si hay más de una, no asumas que fue el alta.

## Ejemplo completo

`assets/ejemplo-coleccion.tsx.txt` es `/proveedores` migrada: mismas consultas, misma acción, mismo CSV. Se probó en una copia, con datos inventados y sin base:

| | Antes | Después |
| --- | --- | --- |
| Ancho sobrante a 390 px | **235 px** | 0 |
| Búsqueda y filtros | no | sí, en la URL |
| Consultar un proveedor | cambia de página | panel, sin perder la lista |
| Alta | al pie | botón arriba, en panel |

Foco dentro del panel y cierre con Escape: bien. **No se probó** guardar, ni con la base real, ni con otros roles.

Es una guía de estructura, no un archivo para pegar en otras pantallas.
