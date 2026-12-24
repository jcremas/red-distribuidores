# Verificación

Se suma a `migracion-svi` → `verificacion.md`.

## Comandos

Auditoría de coherencia (solo lee; tarda menos de un segundo):

```bash
node .claude/skills/sistema-ui-svi/scripts/auditar-coherencia.mjs --comparar .claude/skills/sistema-ui-svi/linea-de-base.json
```

Colores fuera de tokens:

```bash
node .claude/skills/migracion-svi/scripts/auditar-ui.mjs --comparar docs/ui-linea-de-base.json
```

Pruebas y compilación:

```bash
node --experimental-strip-types --test lib/__pruebas__/*.test.ts
```

```bash
npm run build
```

| Código | Pendiente |
| --- | --- |
| E1 · E2 | encabezado viejo · mezcla de viejos y nuevos |
| K1 · B1 · F1 | `Stat` · `Badge` · `Filtros` |
| T1 | tabla sin versión para celular |
| N1 · N2 | título distinto del menú · detalle sin volver |
| C1 · D1 | tonos propios · formato propio |
| U1 | parámetros de URL fuera del contrato |

El auditor lee el texto de cada `page.tsx`, **no** los componentes que importa: cero pendientes no prueba que se vea bien. Al cerrar un lote, regenerá `linea-de-base.json` con `--json`.

## A mano

**Tamaños**: 390 y 1280 px. Sin desplazamiento horizontal; nada tapado por la barra inferior, el botón flotante o el teclado.

**Temas**: claro y nocturno, con cada insignia visible.

**Teclado**: Tab llega a todo y se ve dónde está; el panel atrapa el foco, Escape lo cierra y el foco vuelve.

**Recorrido**: filtrar → abrir ficha → cerrar → el filtro sigue. Entrar al detalle → «←» → el filtro sigue. Recargar con el panel abierto.

**Datos**: con muchos, con uno, con ninguno, nombre muy largo, cifra de ocho dígitos, valor nulo y falla de lectura.

**Roles**: cada rol que entra. Enólogo y operario: ninguna cifra de plata, tampoco en CSV ni `title`. Dos distribuidores y dos clientes: nadie ve lo del otro.

**Formularios**: guardar bien, guardar con error, doble toque. Con datos de prueba, nunca en producción.

## Informe

Tres listas: **probado** (cómo), **no probado** (por qué) y **decisiones pendientes**. Una revisión visual o con axe no es una certificación de accesibilidad ni una prueba con usuarios.
