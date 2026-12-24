#!/usr/bin/env node
// Auditoría de la migración al estilo 3.0. Solo lee archivos: no modifica nada.
// Uso:
//   node auditar-ui.mjs                 tabla por pantalla y totales
//   node auditar-ui.mjs --json > base.json   guarda la línea de base
//   node auditar-ui.mjs --comparar base.json  falla (salida 1) si algún archivo empeoró
//   node auditar-ui.mjs --md            tabla en Markdown para pegar en el PR
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const RAIZ = process.cwd();
const CARPETAS = ['app', 'components'].filter((c) => existsSync(join(RAIZ, c)));
const FAMILIAS = 'neutral|gray|slate|zinc|stone|red|green|emerald|lime|amber|yellow|orange|blue|sky|indigo|violet|purple|pink|rose|teal|cyan';
const PREFIJOS = 'bg|text|border|ring|divide|from|to|via|fill|stroke|outline|decoration|placeholder|accent|caret|shadow';
const REGLAS = {
  // Colores crudos de Tailwind: no cambian con el modo nocturno.
  crudo: new RegExp(`(?<![\\w-])(?:[a-z-]+:)*(?:${PREFIJOS})-(?:${FAMILIAS})-\\d{2,3}(?:\\/\\d+)?`, 'g'),
  // Blanco y negro fijos: superficie clara en modo nocturno o texto invisible.
  fijo: new RegExp(`(?<![\\w-])(?:[a-z-]+:)*(?:${PREFIJOS})-(?:white|black)(?:\\/\\d+)?(?![\\w-])`, 'g'),
  // Colores del estilo anterior (vino, tinta).
  anterior: new RegExp(`(?<![\\w-])(?:[a-z-]+:)*(?:${PREFIJOS})-(?:vino|tinta)(?:-[a-z]+)?(?:\\/\\d+)?(?![\\w-])`, 'g'),
  // Hex sueltos dentro de pantallas.
  hex: /#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b(?![0-9a-zA-Z])/g,
  // Formato fuera de lib/format.
  formato: /\.toLocale(?:Date|Time)?String\(/g,
};
const EXCLUIR_HEX = /tailwind\.config|globals\.css|manifest\.ts|tema-script|icon\.|opengraph/;

function archivos(dir) {
  const out = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...archivos(p));
    else if (/\.(tsx|ts)$/.test(n)) out.push(p);
  }
  return out;
}

const filas = [];
for (const c of CARPETAS) for (const f of archivos(join(RAIZ, c))) {
  const rel = relative(RAIZ, f).replaceAll('\\', '/');
  const txt = readFileSync(f, 'utf8');
  const cuenta = {};
  for (const [k, re] of Object.entries(REGLAS)) {
    if (k === 'hex' && EXCLUIR_HEX.test(rel)) { cuenta[k] = 0; continue; }
    if (k === 'formato' && /lib\/format/.test(rel)) { cuenta[k] = 0; continue; }
    cuenta[k] = (txt.match(re) ?? []).length;
  }
  const total = cuenta.crudo + cuenta.fijo + cuenta.anterior + cuenta.hex;
  filas.push({
    archivo: rel,
    lineas: txt.split('\n').length,
    ...cuenta,
    total,
    usaSvi: /components\/svi\//.test(txt) || rel.startsWith('components/svi/'),
    esPantalla: /(^|\/)page\.tsx$/.test(rel),
    cliente: /^['"]use client['"]/m.test(txt),
  });
}
filas.sort((a, b) => b.total - a.total || a.archivo.localeCompare(b.archivo));

const suma = (k) => filas.reduce((s, f) => s + f[k], 0);
const resumen = {
  archivos: filas.length,
  pantallas: filas.filter((f) => f.esPantalla).length,
  pantallasLimpias: filas.filter((f) => f.esPantalla && f.total === 0).length,
  pantallasSinSvi: filas.filter((f) => f.esPantalla && !f.usaSvi).length,
  crudo: suma('crudo'), fijo: suma('fijo'), anterior: suma('anterior'), hex: suma('hex'), formato: suma('formato'),
  total: suma('total'),
};

const args = process.argv.slice(2);
if (args.includes('--json')) {
  console.log(JSON.stringify({ resumen, filas }, null, 1));
  process.exit(0);
}

const iCmp = args.indexOf('--comparar');
if (iCmp >= 0) {
  const ruta = args[iCmp + 1];
  if (!ruta || !existsSync(ruta)) { console.error('Falta el archivo de línea de base: --comparar base.json'); process.exit(2); }
  const base = JSON.parse(readFileSync(ruta, 'utf8'));
  const antes = new Map(base.filas.map((f) => [f.archivo, f]));
  const peores = filas.filter((f) => f.total > (antes.get(f.archivo)?.total ?? 0));
  const mejores = filas.filter((f) => antes.has(f.archivo) && f.total < antes.get(f.archivo).total);
  console.log(`Antes: ${base.resumen.total} usos fuera de tokens · Ahora: ${resumen.total} · Diferencia: ${resumen.total - base.resumen.total}`);
  console.log(`Pantallas limpias: ${base.resumen.pantallasLimpias} → ${resumen.pantallasLimpias} de ${resumen.pantallas}`);
  for (const f of mejores) console.log(`  mejoró  ${f.archivo}: ${antes.get(f.archivo).total} → ${f.total}`);
  for (const f of peores) console.log(`  EMPEORÓ ${f.archivo}: ${antes.get(f.archivo)?.total ?? 0} → ${f.total}`);
  if (peores.length) { console.error(`\n${peores.length} archivo(s) sumaron colores fuera de tokens. Corregilos antes de seguir.`); process.exit(1); }
  console.log('\nNingún archivo empeoró.');
  process.exit(0);
}

const md = args.includes('--md');
const pend = filas.filter((f) => f.total > 0);
if (md) {
  console.log('| Archivo | Líneas | Crudos | Blanco/negro | Anterior | Hex | Total | Usa svi |');
  console.log('|---|---:|---:|---:|---:|---:|---:|:---:|');
  for (const f of pend) console.log(`| \`${f.archivo}\` | ${f.lineas} | ${f.crudo} | ${f.fijo} | ${f.anterior} | ${f.hex} | ${f.total} | ${f.usaSvi ? 'sí' : 'no'} |`);
} else {
  const w = Math.min(70, Math.max(...pend.map((f) => f.archivo.length), 10));
  console.log(`${'Archivo'.padEnd(w)}  crudo  b/n  anter  hex  total  svi`);
  for (const f of pend) console.log(`${f.archivo.slice(-w).padEnd(w)}  ${String(f.crudo).padStart(5)}  ${String(f.fijo).padStart(3)}  ${String(f.anterior).padStart(5)}  ${String(f.hex).padStart(3)}  ${String(f.total).padStart(5)}  ${f.usaSvi ? 'sí' : 'no'}`);
}
console.log(`\nArchivos revisados: ${resumen.archivos} · Pantallas: ${resumen.pantallas} · Limpias: ${resumen.pantallasLimpias} · Sin componentes svi: ${resumen.pantallasSinSvi}`);
console.log(`Colores crudos: ${resumen.crudo} · Blanco/negro fijos: ${resumen.fijo} · Estilo anterior: ${resumen.anterior} · Hex: ${resumen.hex} · Total: ${resumen.total}`);
console.log(`Formato fuera de lib/format (toLocaleString): ${resumen.formato}`);
