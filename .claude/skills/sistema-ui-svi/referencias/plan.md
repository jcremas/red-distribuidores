# Plan para llegar a la coherencia completa

Línea de base 3.31.0: **127 pantallas, 23 sin pendientes**. La lista viva sale del auditor con `--todas`.

## Orden

Primero lo compartido, que mejora muchas pantallas con pocos cambios. Después, por uso.

| Lote | Qué | Pantallas |
| --- | --- | --- |
| **0 · Compartido** | botón flotante sobre los paneles; encabezados numéricos a la derecha; íconos repetidos; `BarraLista` con todos los parámetros de panel | todas |
| **1 · Decisiones** ✓ 3.31.0 | tokens de contraste, tabla única de estados, nombres de menú | todas |
| **2 · Red** | uso diario | `/clientes`, `/ventas`, `/stock`, `/conteos`, `/pedidos-clientes`, `/pedidos/[id]`, `/distribuidores/[id]` |
| **3 · Cobranzas y finanzas** | plata | `/cuenta-corriente`, `/cuenta-corriente/a-facturar`, `/pagos`, `/cheques`, `/cashflow`, `/comisiones`, `/costos` |
| **4 · Compras y abastecimiento** | empieza por el ejemplo ya armado | `/proveedores`, `/proveedores/[id]`, `/insumos`, `/depositos`, `/produccion`, `/productos` |
| **5 · Bodega** | sin plata para enólogo y operario | `/bodega`, `/bodega/lotes/[id]`, `/bodega/vasijas/[id]`, vendimia, cortes, embotellados, costos, inventario |
| **6 · CRM y comercial** | | `/crm*`, `/campanas`, `/apoyo`, `/referidos`, `/listas*`, `/competencia`, `/material` |
| **7 · Portal** | carteles, cuando esté aprobada la base | `/cliente/*` |
| **8 · Tableros y configuración** | | `/tablero`, `/estadisticas`, `/usuarios`, `/avisos` |

Cada lote: 3 a 8 archivos que se prueban juntos, una rama, un PR. No mezcles un lote visual con una mejora de comportamiento ni con una migración de base.

`auditar-coherencia.mjs --md` da la tabla para el PR.

## Decisiones

Tomadas por Javier el 24/12/2026: contraste, tonos de estados y nombres únicos (**aplicados en la 3.31.0**); el cliente ve el stock de su distribuidor; lo «Sin stock» se puede pedir.

Pendientes:

1. Quitarle al cliente el permiso de leer el stock de la bodega (`stock_red()`), con migración nueva.
2. Depósito propio de la vinoteca: cómo se descuenta lo que vende.
