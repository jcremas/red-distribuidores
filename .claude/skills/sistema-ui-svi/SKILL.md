---
name: sistema-ui-svi
description: Documento maestro de la interfaz del Sistema Vitivinícola Integral (red-distribuidores, Descomunal). Usala SIEMPRE que se cree, rediseñe, unifique o revise una pantalla, menú, tabla, indicador, tarjeta, cartel, formulario, color, estado o gráfico de Red, Administración, Bodega o el Portal de clientes, aunque el pedido solo diga «que quede igual al resto» o «que sea coherente». Define una sola anatomía de pantalla, navegación, colores, estados, carteles (Destacado, En promoción, Últimas cajas, Sin stock), presentación de datos y textos; ordena la precedencia entre interfaz-svi, navegacion-svi, migracion-svi, ux-ui-svi, ux-ui-build, ux-ui-review y claude-design-to-app; y trae un auditor que mide la coherencia pantalla por pantalla. No cambia reglas de negocio, permisos ni la base.
---

# Sistema UI SVI: una sola interfaz

Objetivo: quien aprendió a usar **una** pantalla ya sabe usar **todas**. La persona siempre sabe dónde está, qué requiere atención y qué puede hacer.

El color ya está migrado a tokens (124 de 125 pantallas). Lo que falta unificar es la **estructura**: 86 pantallas con el encabezado anterior, 60 con tablas sin versión para celular, 37 con parámetros de URL propios. Por eso esta skill se ocupa primero de la forma y después de los colores. Medición del 24/12/2026; medí de nuevo antes de citarla.

## 1. Quién manda

De mayor a menor. Ante una contradicción gana la de arriba.

1. El pedido actual de Javier.
2. `CLAUDE.md` del repositorio (negocio, permisos, ramas, versión, aprobaciones).
3. **Las skills SVI en su tema**: siguen vigentes y se leen igual.
   - `migracion-svi`: orden de migración, vasijas, gráficos, tienda y carrito, seguimiento, informes, Tablero/Lista.
   - `navegacion-svi`: barra compacta, espacios, íconos, celular.
   - `interfaz-svi`: criterio de «qué tengo que hacer hoy», fichas, filtros, contraste nocturno.
   - `ux-ui-svi`: aspecto general y tokens.
4. **Esta skill**: lo que las cruza y las contradicciones de [referencias/precedencia.md](referencias/precedencia.md). Reemplaza **solo** lo que esa tabla nombra.
5. `ux-ui-build` / `ux-ui-review`: método y accesibilidad. No cambian el estilo.
6. El prototipo de Lovable: referencia de **forma**. Nunca de datos, reglas ni código.

El código real gana sobre cualquier documento cuando describe lo que existe. Si una skill dice una cosa y el código otra, verificá, seguí el código y avisalo.

## 2. Qué leer

| Si vas a tocar… | Leé |
| --- | --- |
| Menú, nombres, volver, URL, íconos, espacios | [navegacion.md](referencias/navegacion.md) |
| Colores, estados, insignias, contraste | [color-y-estados.md](referencias/color-y-estados.md) |
| Tarjetas con imagen, tienda, carteles | [carteles.md](referencias/carteles.md) |
| Indicadores, tablas, listas, gráficos, formatos, textos | [datos.md](referencias/datos.md) |
| Migrar una pantalla vieja | [equivalencias.md](referencias/equivalencias.md) y `assets/ejemplo-coleccion.tsx.txt` |
| Elegir por dónde seguir | [plan.md](referencias/plan.md) |
| Un diseño de Claude Design o Lovable | [claude-design-lovable.md](referencias/claude-design-lovable.md) |
| Cerrar un cambio | [verificacion.md](referencias/verificacion.md) |

## 3. Anatomía única

Toda pantalla interna se arma en este orden. Lo que no aplica se omite; no se cambia de lugar.

```
1 Encabezado      sobre (Espacio · Grupo) + título = nombre del menú + bajada + acciones
2 Aviso           ?ok= / ?error=   (si hay un panel abierto, el aviso va dentro del panel)
3 Lo pendiente    solo si hay algo que decidir hoy, con el enlace para resolverlo
4 Indicadores     2 a 4 Kpi; cada uno lleva a la lista ya filtrada
5 Barra de lista  búsqueda + chips con contador + total de lo visible + Limpiar
6 Contenido       ListaAdaptable (tabla en PC, tarjetas en celular) o Tablero
7 Panel lateral   ?ver= ficha · ?nuevo=1 alta · ?editar= edición
```

Por qué: responde primero «¿qué tengo que hacer?» y después «¿cómo está todo?», y consultar un detalle no hace perder la lista.

| Tipo | Se usa para | Partes | Modelo en el repo |
| --- | --- | --- | --- |
| **Inicio** | entrada a un espacio | 1, 3, 4, accesos | `/administracion`, `/bodega/inicio` |
| **Colección** | muchas cosas iguales | 1 a 7 | `/pedidos` |
| **Ficha rápida** | consultar una sin salir | panel: insignias, 2 a 4 cifras, datos, acción | `FichaPedido` |
| **Detalle** | trabajar sobre una | «← Colección», 1, 2, 4, paneles | `/pedidos/[id]` (falta migrar) |
| **Registro corto** | hasta unos 10 campos | panel `?nuevo=1` | `HojaNuevoPedido` |
| **Registro largo** | renglones, pasos, cálculos | página propia, resumen fijo | `/bodega/movimientos/nuevo` |
| **Tablero** | comparar y decidir | 1, 4, gráficos | `/tablero` (falta migrar) |
| **Tienda** | el cliente compra | marco propio, tarjetas con imagen | `/cliente` |

Si una pantalla no entra en ninguno, no inventes un tipo: preguntale a Javier.

## 4. Reglas que no se negocian

**Navegación**
- Una cosa tiene **un nombre**: el mismo en menú, título, búsqueda y enlaces.
- `sobre` dice dónde estás: `Bodega · Vino`, `Administración · Compras`. El grupo es el del menú.
- Todo detalle vuelve con «← Nombre de la colección». Con esa flecha, la app recupera los filtros.
- Filtros, vista y panel viven en la URL, con los nombres del contrato. El botón Atrás siempre funciona.
- Ningún ícono se repite dentro de un mismo menú.

**Color**
- Solo tokens de `app/tema.css`. Nada de hex, `rgb()`, `bg-red-500` ni `style={{color}}`.
- Verde, ámbar, rojo y azul significan **estado**. Bordó es marca y acción. Dorado es destaque.
- Un estado tiene el mismo color en todas las pantallas: sale de `tonoEstado()`, no de un mapa local.
- El color nunca va solo: siempre con texto.
- El color del vino no se usa para estados, ni al revés.

**Datos**
- Formatos solo desde `lib/format.ts`. Sin dato es «—»; cero es «0».
- Números a la derecha, con su encabezado también a la derecha, y `tabular-nums`.
- Toda tabla tiene su versión en tarjetas para el celular con los mismos datos.
- Todo total aclara de qué es: responde a los filtros visibles.
- Vacío, error y «no tenés permiso» son tres mensajes distintos.

**Acciones**
- **Una** acción principal (bordó) por pantalla o panel. El resto, con borde.
- Botones con verbo y objeto: «Registrar pago», «Nuevo proveedor». No «Aceptar» ni «Enviar».
- Lo irreversible se confirma diciendo qué va a pasar.
- 44 px de alto en celular.

**Carteles**
- Como máximo **uno arriba** (comercial) y **uno abajo** (stock). Solo si el dato es cierto.
- El cliente ve el stock **de su distribuidor**. «Sin stock» se puede pedir igual.

**Permisos**
- El enólogo y el operario **no ven plata**: ni en cifras, ni en CSV, ni en tooltips.
- Ocultar un botón no es un permiso: decide el servidor.

## 5. Qué no se toca en un cambio visual

`supabase/migrations/`, `acciones.ts`, los `name=` de los formularios, las funciones `rpc`, los permisos y el contenido de los CSV. Si el diseño necesita un dato que no existe, frená y proponelo: **los cambios de base llevan aprobación escrita de Javier**. Tampoco se agregan dependencias: el movimiento es CSS y los gráficos son SVG propios.

## 6. Cómo trabajar

1. **Medí**: `node .claude/skills/sistema-ui-svi/scripts/auditar-coherencia.mjs --ruta /la-ruta`.
2. **Anotá lo que la pantalla hace hoy**: campos, acciones, enlaces, parámetros, qué ve cada rol, exportar, imprimir.
3. **Elegí el tipo** de la sección 3 y abrí su modelo.
4. **Reutilizá** `components/svi/*`. ¿Falta una pieza? Sumala a `/guia-estilos` antes de usarla.
5. **Cambiá la forma, no el contenido.** Mejoras de comportamiento, en otro PR.
6. **Verificá** con [verificacion.md](referencias/verificacion.md).
7. **PR** según `CLAUDE.md`, con el antes y después del auditor, lo probado y lo que no.

Si el pedido es solo «revisá» o «qué opinás», entregá hallazgos y no edites.

## 7. Cuándo frenar y preguntar

- Hace falta una columna, función, permiso o dependencia nueva.
- Hay que cambiar un token: se ve en toda la app.
- Dos pantallas parecen lo mismo y dan ganas de juntarlas.
- No entendés para qué sirve algo que la pantalla hace.
- Está en la lista de decisiones pendientes de [plan.md](referencias/plan.md).

## 8. Está terminado cuando

- La pantalla sigue su tipo y el auditor queda sin pendientes, o la excepción está escrita en el PR.
- `--comparar` dice «Nada empeoró» y `npm run build` termina bien.
- Todo lo anotado en el paso 2 sigue funcionando.
- Se usa entera a 390 px sin desplazamiento horizontal, y a 1280 px.
- Se lee en claro y en nocturno, y se maneja con teclado.
- Cada rol ve lo mismo que antes, ni más ni menos.
- El informe separa lo probado de lo que no. No afirmes «cumple WCAG» ni «validado con usuarios» si nadie lo hizo.
