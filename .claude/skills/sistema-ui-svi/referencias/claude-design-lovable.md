# Claude Design y Lovable

`claude-design-to-app` crea o completa un proyecto **de Lovable**. La aplicación real es otra: el repositorio `red-distribuidores`. Un diseño aprobado no llega solo a producción.

## Recorrido

1. **Diseñar**: en Claude Design, con los tokens de `app/tema.css`, los tipos de pantalla y los nombres reales del menú. Datos de ejemplo inventados.
2. **Prototipar** (opcional): si Javier lo manda a Lovable, seguí `claude-design-to-app`. Cada mensaje al agente gasta créditos: decí qué se hará, estimá y esperá un sí **por cada uno**. Publicar también lleva su propio sí.
3. **Aprobar la forma**: Javier la mira en celular y PC, claro y nocturno.
4. **Construir en el repo**: con esta skill, usando `components/svi/*` y los datos reales.
5. **Comparar**: mismas medidas, lado a lado; anotá las diferencias y su motivo.

## Qué se trae y qué no

| Sí | No |
| --- | --- |
| Composición, jerarquía, espaciado, orden | Código TanStack, Zustand, shadcn, framer-motion |
| Textos aprobados | Precios, stock, clientes y umbrales de ejemplo |
| Recorridos | Reglas: el prototipo avisa «Últimas cajas» con menos de 100 unidades fijas; acá decide el stock mínimo |

El prototipo no tiene login ni permisos: que algo se vea ahí no dice quién puede verlo.

Leer el proyecto no gasta créditos. Si un diseño contradice esta skill, no lo adaptes en silencio: mostrá la diferencia y preguntá.
