'use client';

import { useMemo, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { BotonValor } from './boton-valor';

// ---------------------------------------------------------------------
// Importador de planillas (fase 0): pegar desde Excel o subir un CSV.
// Solo lee y muestra; la validación de verdad la hace la base (Revisar = prueba sin guardar).
// ---------------------------------------------------------------------
export type Columna = { clave: string; titulo: string; ejemplo: string[]; ayuda?: string; obligatoria?: boolean };

const sinAcentos = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const normalizar = (s: string) => sinAcentos(s.trim().toLowerCase()).replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

function partirLinea(linea: string, sep: string) {
  if (sep === '\t') return linea.split('\t');
  const out: string[] = [];
  let cur = '';
  let comillas = false;
  for (let i = 0; i < linea.length; i++) {
    const c = linea[i];
    if (c === '"') {
      if (comillas && linea[i + 1] === '"') { cur += '"'; i++; } else comillas = !comillas;
    } else if (c === sep && !comillas) { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur);
  return out;
}

function leer(texto: string, columnas: Columna[]) {
  const lineas = texto.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim() !== '');
  if (lineas.length < 2) return { filas: [] as Record<string, string>[], desconocidas: [] as string[], faltan: [] as string[] };
  const primera = lineas[0];
  const sep = primera.includes('\t') ? '\t' : (primera.match(/;/g)?.length ?? 0) >= (primera.match(/,/g)?.length ?? 0) ? ';' : ',';
  const alias: Record<string, string> = {};
  for (const c of columnas) {
    alias[normalizar(c.clave)] = c.clave;
    alias[normalizar(c.titulo)] = c.clave;
  }
  Object.assign(alias, { capacidad: 'capacidad_l', capacidad_litros: 'capacidad_l', litros_capacidad: 'capacidad_l', ano: 'anio', anio_barrica: 'anio', dueño: 'dueno', duenio: 'dueno', propietario: 'dueno', productor: 'dueno', codigo_lote: 'lote', vino: 'nombre', frio: 'control_temperatura' });
  const encabezados = partirLinea(primera, sep).map((h) => alias[normalizar(h)] ?? null);
  const desconocidas = partirLinea(primera, sep).filter((_, i) => !encabezados[i]).filter((h) => h.trim());
  const filas = lineas.slice(1).map((l) => {
    const valores = partirLinea(l, sep);
    const f: Record<string, string> = {};
    encabezados.forEach((k, i) => { if (k) f[k] = (valores[i] ?? '').trim(); });
    return f;
  }).filter((f) => Object.values(f).some((v) => v !== ''));
  const faltan = columnas.filter((c) => c.obligatoria && !encabezados.includes(c.clave)).map((c) => c.titulo);
  return { filas, desconocidas, faltan };
}

function Boton({ nombre, valor, children, variante }: { nombre: string; valor: string; children: React.ReactNode; variante: 'primario' | 'secundario' }) {
  const { pending } = useFormStatus();
  return (
    <BotonValor name={nombre} value={valor} disabled={pending} className={variante === 'primario' ? 'btn' : 'btn-sec'}>
      {pending ? 'Procesando…' : children}
    </BotonValor>
  );
}

export function Importador({
  nombre,
  columnas,
  accion,
  conFecha = false,
}: {
  nombre: string;
  columnas: Columna[];
  accion: (f: FormData) => void | Promise<void>;
  conFecha?: boolean;
}) {
  const [texto, setTexto] = useState('');
  const { filas, desconocidas, faltan } = useMemo(() => leer(texto, columnas), [texto, columnas]);

  const plantilla = () => {
    const sep = ';';
    const esc = (v: string) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const n = Math.max(...columnas.map((c) => c.ejemplo.length));
    const lineas = [columnas.map((c) => c.titulo).join(sep), ...Array.from({ length: n }, (_, i) => columnas.map((c) => esc(c.ejemplo[i] ?? '')).join(sep))];
    const blob = new Blob(['\uFEFF' + lineas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `plantilla-${nombre}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <form action={accion} className="space-y-4">
      <input type="hidden" name="filas" value={JSON.stringify(filas)} />
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <button type="button" className="btn-sec" onClick={plantilla}>Descargar plantilla (Excel / CSV)</button>
        <label className="btn-sec cursor-pointer">
          Subir CSV
          <input
            type="file"
            accept=".csv,.txt,text/csv,text/plain"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) setTexto(await f.text());
            }}
          />
        </label>
        <span className="text-xs text-muted-foreground">o copiá las celdas en Excel (con la fila de títulos) y pegalas acá abajo</span>
      </div>
      <textarea
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        rows={6}
        className="input w-full font-mono text-xs"
        placeholder={columnas.map((c) => c.titulo).join('\t')}
      />

      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer">Qué va en cada columna</summary>
        <ul className="mt-2 grid gap-1 md:grid-cols-2">
          {columnas.map((c) => (
            <li key={c.clave}><b>{c.titulo}</b>{c.obligatoria && ' (obligatoria)'}{c.ayuda && ` — ${c.ayuda}`}</li>
          ))}
        </ul>
      </details>

      {!!faltan.length && <p className="text-sm font-medium text-destructive">Faltan columnas: {faltan.join(', ')}</p>}
      {!!desconocidas.length && <p className="text-xs text-warning-foreground">Columnas que no se usan: {desconocidas.join(', ')}</p>}

      {!!filas.length && (
        <div>
          <div className="mb-2 text-sm text-muted-foreground">{filas.length} filas leídas{filas.length > 30 && ' (se muestran las primeras 30)'}</div>
          <div className="-mx-4 max-h-80 overflow-auto">
            <table className="tabla min-w-full text-xs">
              <thead><tr><th>#</th>{columnas.map((c) => <th key={c.clave}>{c.titulo}</th>)}</tr></thead>
              <tbody>
                {filas.slice(0, 30).map((f, i) => (
                  <tr key={i}><td className="text-muted-foreground">{i + 1}</td>{columnas.map((c) => <td key={c.clave}>{f[c.clave] ?? ''}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-end gap-3">
        {conFecha && (
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">Fecha del saldo inicial</span>
            <input type="date" name="fecha" className="input" defaultValue={new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10)} />
          </label>
        )}
        <Boton nombre="modo" valor="probar" variante="secundario">Revisar sin guardar</Boton>
        <Boton nombre="modo" valor="importar" variante="primario">Importar</Boton>
        <span className="text-xs text-muted-foreground">Si una fila tiene un error no se importa nada y te decimos cuál es.</span>
      </div>
    </form>
  );
}
