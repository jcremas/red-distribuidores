# Navegación

Complementa `navegacion-svi` (barra compacta, móvil) y `migracion-svi` → `tablero-y-lista.md`.

## Fuentes de verdad

- Destinos y grupos: `lib/menus.ts` y `app/(cliente)/layout.tsx`.
- Íconos: `components/svi/iconos.ts`. No mantengas otra lista.
- Barra, menú móvil y Registrar: `components/svi/shell.tsx`.

Espacios: **Red**, **Administración** y **Bodega** para internos; solo Bodega para enólogo y operario; distribuidor, revendedor directo y cliente tienen un espacio único.

## Un nombre por cosa

Menú, título (`h1`), búsqueda global y enlaces usan el mismo nombre. Si el rol cambia el nombre («Pedidos» / «Mis pedidos»), cambia en los dos lados. Los verbos quedan para «Registrar» y los botones.

`sobre` = `Espacio · Grupo del menú`. Quien tiene un solo espacio ve solo el grupo.

Nombres aprobados por Javier (24/12/2026), aplicados en la 3.31.0. Usalos también en enlaces, ayudas y mensajes:

| Ruta | Nombre |
| --- | --- |
| `/bodega` | Mapa de vasijas |
| `/bodega/analisis` | Análisis |
| `/bodega/costos` | Costos de bodega |
| `/bodega/movimientos/nuevo` | Registrar movimiento |
| `/bodega/muestras` | Muestras de granel |
| `/bodega/tablero` | Tablero de la bodega |
| `/compras` | Tablero de compras |
| `/compras/solicitudes` | Solicitudes de compra |
| `/stock-bodega` | Stock de la bodega |
| `/competencia` | Precios de la competencia |
| `/ventas` | Ventas de distribuidores · Mis ventas (distribuidor) |
| `/listas-clientes` | Listas para clientes |
| `/clientes` | Clientes · Mis clientes (distribuidor) |
| `/campanas` | Campañas · Campañas vigentes (distribuidor y directo) |
| `/conteos` | Conteos y devoluciones |
| `/estadisticas` | Estadísticas · Mis estadísticas (distribuidor) |
| `/cliente/pedidos/nuevo` | Revisá y confirmá |

Queda `/envios` (nueva en la 3.30.0): el menú dice «Envíos y transportistas» y el título «Envíos».

## Volver

- Todo detalle y registro largo abre con un enlace `← Colección`, arriba del título.
- El texto tiene que **empezar con «←» o «Volver»** y apuntar a la ruta limpia: así `recordar-listas.tsx` devuelve los filtros. Con un ícono en lugar del carácter no funciona.
- Hoy faltan: `/distribuidores/[id]`, `/pedidos/[id]`, `/ventas/nueva`.
- Panel lateral: cierra con ✕, con Escape, tocando afuera y con Atrás. El foco entra al panel y vuelve a donde estaba.

## Contrato de la URL

| Parámetro | Significa |
| --- | --- |
| `q` | texto buscado |
| `estado` | chip principal (etapa, situación, estado) |
| `tipo`, `distribuidor`, `cartera` | otros filtros |
| `desde`, `hasta` | período (AAAA-MM-DD) |
| `orden` | criterio de orden |
| `vista` | `tablero` o `lista` |
| `tab` | pestaña dentro de una ficha o detalle |
| `ver` | id de la ficha abierta |
| `nuevo=1` | panel de alta |
| `editar` | id en edición |
| `ok`, `error` | resultado de una acción |

Hoy una misma letra significa cosas distintas: `v` es cartera en Ventas y vista en Cheques. Al migrar una pantalla:

1. Leé el nombre nuevo y, si no está, el viejo: `const estado = sp.estado ?? sp.f`. Los enlaces guardados y los de emails siguen andando.
2. Generá solo el nuevo.
3. Buscá quién enlaza a la ruta (`grep -rn "/ruta?"`): menús, `iconos.ts` (`PARAMS_ACCION`), avisos, `acciones.ts`. **No edites `acciones.ts` por esto**: con la compatibilidad alcanza.
4. Los parámetros de paneles no son filtros. `BarraLista` hoy excluye `ver` y `nuevo`, pero no `nueva`, `editar` ni `pago`: pasale solo los criterios de la lista.

## Íconos

Uno por destino, el mismo en todos lados. Repetidos hoy y propuesta con `lucide-react` (comprobá que el nombre exista antes de importarlo):

| Menú | Repetido | Propuesta |
| --- | --- | --- |
| Distribuidor | `ListOrdered`: Todos los pedidos, Listas para clientes | Listas para clientes → `BookUser` |
| Bodega | `PackageCheck`: Embotellado, Recibir mercadería | Embotellado → `Milk` o `Wine` |
| Bodega | `Cylinder`: Vasijas, Barricas | Barricas → `Barrel` |
| Portal y directo | `ShoppingCart`: Mis pedidos, Hacer pedido | Mis pedidos → `ClipboardList` |

## Celular

Barra inferior con tres accesos y «Más», que muestra **todo** el menú. El botón flotante registra.

**Defecto comprobado en navegador (390 px):** el botón flotante queda **encima** del panel lateral y tapa campos, porque los dos usan `z-50`. Corrección: que el flotante no se muestre con un panel abierto, o que quede por debajo. Es un arreglo de `shell.tsx` que mejora todas las pantallas a la vez.

A comprobar: foco al abrir «Más» y flechas del teclado en los menús.
