#!/usr/bin/env node
// Auditoría de COHERENCIA de la interfaz SVI (estructura, navegación, datos y contraste). Solo lee archivos.
// Complementa a auditar-ui.mjs (migracion-svi), que mide los colores fuera de los tokens.
//   node auditar-coherencia.mjs                    resumen + pantallas con más pendientes
//   node auditar-coherencia.mjs --todas            una línea por cada pantalla
//   node auditar-coherencia.mjs --ruta /pedidos    solo esa ruta y las que cuelgan de ella
//   node auditar-coherencia.mjs --md | --json      tabla para el PR | datos completos
//   node auditar-coherencia.mjs --comparar b.json  salida 1 si algún indicador empeoró
// Límite: mira el texto de cada page.tsx, no los componentes que importa. Es una guía para priorizar, no una prueba.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const arg = process.argv.slice(2);
const con = (f) => arg.includes(f);
const val = (f) => (con(f) ? arg[arg.indexOf(f) + 1] : undefined);
let raiz = val('--raiz') ?? process.cwd();
while (!existsSync(join(raiz, 'app/tema.css'))) {
  const arriba = join(raiz, '..');
  if (arriba === raiz) { console.error('No encuentro app/tema.css: corré esto dentro del repositorio red-distribuidores o usá --raiz.'); process.exit(2); }
  raiz = arriba;
}
const leer = (f) => { try { return readFileSync(join(raiz, f), 'utf8'); } catch { return ''; } };
const caminar = (d) => readdirSync(join(raiz, d), { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? caminar(join(d, e.name)) : e.name === 'page.tsx' ? [join(d, e.name)] : []);

const CODIGOS = {
  E1: 'encabezado viejo (PageHeader)', E2: 'mezcla componentes viejos y svi', K1: 'indicadores viejos (Stat)', B1: 'insignias viejas (Badge)',
  T1: 'tabla sin versión para celular', F1: 'filtros viejos (Filtros)', N1: 'el título no coincide con el menú', N2: 'detalle sin enlace de vuelta',
  C1: 'tabla de tonos propia', D1: 'formato de número o fecha propio', U1: 'parámetros de URL fuera del contrato',
};
const CONTRATO = new Set(['ok', 'error', 'q', 'estado', 'vista', 'cartera', 'desde', 'hasta', 'orden', 'ver', 'nuevo', 'editar', 'tab', 'distribuidor', 'tipo', 'pagina']);
const FUERA = new Set(['v', 'e', 'f', 's', 'c', 'p', 'r', 'g', 'd', 'nueva', 'pago', 'etapa', 't']);

// ---- menús: ruta → nombres
const menus = leer('lib/menus.ts') + leer('app/(cliente)/layout.tsx');
const nombres = {};
// solo destinos del menú: las acciones de «Registrar» y los accesos del celular no son el nombre de una pantalla
const soloMenu = menus.replace(/const REGISTRAR_BODEGA[\s\S]*?\n\];/, '').replace(/const ABAJO_\w+[\s\S]*?\];/g, '').replace(/registrar: \[[^\]]*\]/g, '');
for (const m of soloMenu.matchAll(/href: '([^'?]+)', label: '([^']+)'/g)) (nombres[m[1]] ??= new Set()).add(m[2]);

const analizar = (f) => {
  const t = leer(f);
  const ruta = '/' + relative('app', f).split(sep).filter((p) => !/^\(.*\)$/.test(p) && p !== 'page.tsx').join('/');
  const h = {};
  const marca = (c, det = true) => { h[c] = det; };
  const viejo = /<(PageHeader|Stat|Badge|Card|Filtros|Tabla)\b/.test(t);
  const nuevo = /<(Encabezado|Kpi|Insignia|Panel|BarraLista|ListaAdaptable|TablaApilada|FormFiltros|Hoja|FichaLateral)\b/.test(t);
  if (/<PageHeader\b/.test(t)) marca('E1');
  if (viejo && nuevo) marca('E2');
  if (/<Stat\b/.test(t)) marca('K1');
  if (/<Badge\b/.test(t)) marca('B1');
  if (/<(Tabla|table)\b/.test(t) && !/<(ListaAdaptable|TablaApilada)\b/.test(t) && !/md:hidden/.test(t)) marca('T1');
  if (/<Filtros\b/.test(t)) marca('F1');
  if (/(?:const|let)\s+\w*tono\w*\s*(?::\s*Record<[^=]+)?=\s*\{/i.test(t)) marca('C1');
  if (/toLocale(Date|Time)?String\(|new Intl\./.test(t)) marca('D1');
  const tits = [...t.matchAll(/<(?:PageHeader|Encabezado)\b[^>]*?\btitulo=(?:"([^"]+)"|\{((?:[^{}]|\{[^{}]*\})*)\})/gs)];
  const lits = tits.flatMap((m) => (m[1] ? [m[1]] : [...(m[2] ?? '').matchAll(/'([^']+)'/g)].map((x) => x[1])));
  if (nombres[ruta] && lits.length && !tits.some((m) => m[2]?.includes('`'))) {
    const faltan = [...nombres[ruta]].filter((n) => !lits.includes(n));
    if (faltan.length && !lits.includes('Inicio')) marca('N1', `menú: ${faltan.join(' / ')} → título: ${[...new Set(lits)].join(' / ')}`);
  }
  if ((ruta.includes('[') || /\/nuev[oa]$/.test(ruta)) && !nombres[ruta] && !/←|Volver|<ArrowLeft|redirect\(/.test(t)) marca('N2');
  const sp = new Set([...t.matchAll(/\bsp\.(\w+)/g)].map((m) => m[1]));
  const malos = [...sp].filter((k) => FUERA.has(k)).sort();
  if (malos.length) marca('U1', malos.join(', '));
  return { ruta, archivo: f, hallazgos: h, otros: [...sp].filter((k) => !CONTRATO.has(k) && !FUERA.has(k)) };
};
const filtro = val('--ruta');
const paginas = caminar('app').map(analizar).sort((a, b) => a.ruta.localeCompare(b.ruta))
  .filter((p) => !filtro || p.ruta === filtro || p.ruta.startsWith(filtro.replace(/\/$/, '') + '/'));

// ---- íconos repetidos dentro de un mismo menú
const iconoDe = Object.fromEntries([...leer('components/svi/iconos.ts').matchAll(/'(\/[^']*)': (\w+),/g)].map((m) => [m[1], m[2]]));
const bloques = {
  'Red (internos)': 'const MENU_INTERNO', Distribuidor: 'const MENU_DISTRIBUIDOR', 'Revendedor directo': 'const MENU_DIRECTO',
  Administración: 'function menuAdministracion', Bodega: 'function menuBodega', Portal: 'const MENU_CLIENTE',
};
const repetidos = []; const sinIcono = [];
for (const [n, ancla] of Object.entries(bloques)) {
  const i = menus.indexOf(ancla); if (i < 0) continue;
  const fin = menus.indexOf('\n];', i) < 0 ? menus.indexOf('\n}', i) : Math.min(...['\n];', '\n}\n'].map((x) => menus.indexOf(x, i)).filter((x) => x > 0));
  const g = {};
  for (const m of menus.slice(i, fin).matchAll(/href: '([^']+)'/g)) { const ic = iconoDe[m[1]]; if (!ic) sinIcono.push(`${n}: ${m[1]}`); else (g[ic] ??= new Set()).add(m[1]); }
  for (const [ic, r] of Object.entries(g)) if (r.size > 1) repetidos.push(`${n}: ${ic} → ${[...r].join(', ')}`);
}

// ---- contraste calculado desde los tokens (texto normal: 4,5:1)
const css = leer('app/tema.css').replace(/\/\*[\s\S]*?\*\//g, '');
const tokens = (sel) => Object.fromEntries([...(css.match(new RegExp(sel + '\\s*\\{([^}]*)\\}'))?.[1] ?? '').matchAll(/--([\w-]+):\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)/g)].map((m) => [m[1], [+m[2], +m[3], +m[4]]]));
const lineal = ([L, C, H]) => {
  const h = (H * Math.PI) / 180, a = C * Math.cos(h), b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((v) => Math.min(1, Math.max(0, v)));
};
const g = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055), dg = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const mezcla = (f, b, a) => f.map((x, i) => dg(a * g(x) + (1 - a) * g(b[i])));
const Y = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const razon = (a, b) => { const [x, y] = [Y(a), Y(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const claro = tokens(':root'), oscuro = { ...claro, ...tokens('\\.dark') };
const contraste = [];
for (const [tema, T] of [['claro', claro], ['nocturno', oscuro]]) {
  const c = Object.fromEntries(Object.entries(T).map(([k, v]) => [k, lineal(v)]));
  const par = (n, f, b) => contraste.push({ tema, par: n, razon: Math.round(razon(f, b) * 100) / 100 });
  const enlace = c['primary-texto'] ? 'primary-texto' : 'primary';
  for (const s of ['card', 'background']) {
    par(`texto / ${s}`, c.foreground, c[s]); par(`texto secundario / ${s}`, c['muted-foreground'], c[s]); par(`enlace (${enlace}) / ${s}`, c[enlace], c[s]);
    for (const [n, f, b, a] of [['ok', 'success', 'success', 0.1], ['alerta', 'warning-foreground', 'warning', 0.15], ['peligro', 'destructive', 'destructive', 0.1], ['info', 'info', 'info', 0.1], ['vino', enlace, 'primary', 0.1], ['oro', 'foreground', 'gold', 0.2]])
      par(`insignia ${n} / ${s}`, c[f], mezcla(c[b], c[s], a));
  }
  par('insignia neutra', c['muted-foreground'], c.muted); par('botón principal', c['primary-foreground'], c.primary); par('texto de la barra lateral', c['sidebar-foreground'], c.sidebar);
}
const bajo = contraste.filter((x) => x.razon < 4.5);

const conteo = Object.fromEntries(Object.keys(CODIGOS).map((k) => [k, paginas.filter((p) => p.hallazgos[k]).length]));
const pend = (p) => Object.keys(p.hallazgos).length;
const datos = { pantallas: paginas.length, coherentes: paginas.filter((p) => !pend(p)).length, conteo, repetidos, sinIcono, contraste_bajo: bajo, paginas };

if (con('--json')) console.log(JSON.stringify(datos, null, 1));
else if (con('--comparar')) {
  const b = JSON.parse(readFileSync(val('--comparar'), 'utf8')); const antes = Object.fromEntries(b.paginas.map((p) => [p.ruta, p.hallazgos])); const peor = [];
  for (const p of paginas) for (const k of Object.keys(p.hallazgos)) if (!antes[p.ruta]?.[k]) peor.push(`${p.ruta}: ${CODIGOS[k]}${antes[p.ruta] ? '' : ' (pantalla nueva)'}`);
  for (const r of repetidos) if (!b.repetidos.includes(r)) peor.push('ícono repetido: ' + r);
  for (const x of bajo) if (!b.contraste_bajo.some((y) => y.tema === x.tema && y.par === x.par && y.razon <= x.razon)) peor.push(`contraste ${x.tema}: ${x.par} ${x.razon}:1`);
  if (!filtro) for (const k of Object.keys(CODIGOS)) if (b.conteo[k] !== conteo[k]) console.log(`${k} ${CODIGOS[k]}: ${b.conteo[k]} → ${conteo[k]}`);
  console.log(peor.length ? '\nEMPEORÓ:\n- ' + peor.join('\n- ') : '\nNada empeoró.'); process.exitCode = peor.length ? 1 : 0;
} else {
  const md = con('--md');
  console.log(md ? `| Indicador | Pantallas (de ${paginas.length}) |\n| --- | ---: |` : `${paginas.length} pantallas · ${datos.coherentes} sin pendientes\n`);
  for (const [k, n] of Object.entries(conteo)) console.log(md ? `| ${k} · ${CODIGOS[k]} | ${n} |` : `${String(n).padStart(4)}  ${k}  ${CODIGOS[k]}`);
  console.log(`\nÍconos repetidos en un mismo menú: ${repetidos.length}${repetidos.map((r) => '\n- ' + r).join('')}`);
  if (sinIcono.length) console.log(`Destinos sin ícono: ${sinIcono.join(' · ')}`);
  if (!filtro) console.log(`\nContraste menor a 4,5:1: ${bajo.length}${bajo.map((x) => `\n- ${x.tema}: ${x.par} ${String(x.razon).replace('.', ',')}:1`).join('')}`);
  const n1 = paginas.filter((p) => p.hallazgos.N1); if (n1.length) console.log(`\nNombres distintos en menú y título:${n1.map((p) => `\n- ${p.ruta} · ${p.hallazgos.N1}`).join('')}`);
  const orden = [...paginas].filter(pend).sort((a, b) => pend(b) - pend(a) || a.ruta.localeCompare(b.ruta));
  const ver = con('--todas') || filtro ? orden : orden.slice(0, 15);
  console.log(`\nPantallas con pendientes${ver.length < orden.length ? ` (${ver.length} de ${orden.length}; --todas para el resto)` : ''}:`);
  if (md) console.log('| Pantalla | Pendientes |\n| --- | --- |');
  for (const p of ver) { const h = Object.entries(p.hallazgos).map(([k, d]) => (k === 'U1' ? `U1 (${d})` : k)).join(' '); console.log(md ? `| \`${p.ruta}\` | ${h} |` : `${p.ruta.padEnd(38)} ${h}`); }
}
