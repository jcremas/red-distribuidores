/** Condiciones de una regla de bodega (0036), escritas en texto: una por renglón (o separadas por ;).
 *   acidez_volatil alto        fuera del límite de alerta (alto | bajo)
 *   azucar > 2                 comparación (> >= < <=), decimales con coma o punto
 *   sin malico                 no hay valor cargado
 *   defecto brett              en la última cata
 *   dictamen corregir          de la última cata
 *   estado vino_nuevo, en_crianza
 * La base vuelve a validar todo (trigger antes_regla_bodega). */
export type Condicion =
  | { codigo: string; sentido: 'alto' | 'bajo' }
  | { codigo: string; op: '>' | '>=' | '<' | '<='; valor: number }
  | { falta: string }
  | { defecto: string }
  | { dictamen: string }
  | { estado: string[] };

export function leerCondiciones(texto: string): { condiciones: Condicion[]; error?: string } {
  const condiciones: Condicion[] = [];
  const renglones = texto.split(/[\n;]+/).map((r) => r.trim()).filter(Boolean);
  for (const r of renglones) {
    const t = r.toLowerCase().replace(/\s+/g, ' ');
    let m: RegExpMatchArray | null;
    if ((m = t.match(/^estado (.+)$/))) condiciones.push({ estado: m[1].split(/[ ,]+/).filter(Boolean) });
    else if ((m = t.match(/^defecto ([a-z_]+)$/))) condiciones.push({ defecto: m[1] });
    else if ((m = t.match(/^dictamen ([a-z_]+)$/))) condiciones.push({ dictamen: m[1] });
    else if ((m = t.match(/^sin ([a-z0-9_]+)$/))) condiciones.push({ falta: m[1] });
    else if ((m = t.match(/^([a-z0-9_]+) (alto|bajo)$/))) condiciones.push({ codigo: m[1], sentido: m[2] as 'alto' | 'bajo' });
    else if ((m = t.match(/^([a-z0-9_]+) ?(>=|<=|>|<) ?(-?\d+(?:[.,]\d+)?)$/)))
      condiciones.push({ codigo: m[1], op: m[2] as '>' | '>=' | '<' | '<=', valor: Number(m[3].replace(',', '.')) });
    else return { condiciones, error: `No entiendo la condición «${r}»` };
  }
  if (!condiciones.length) return { condiciones, error: 'Escribí al menos una condición' };
  return { condiciones };
}

export function escribirCondiciones(c: Condicion[]): string {
  return c
    .map((x) =>
      'estado' in x ? `estado ${x.estado.join(', ')}`
      : 'defecto' in x ? `defecto ${x.defecto}`
      : 'dictamen' in x ? `dictamen ${x.dictamen}`
      : 'falta' in x ? `sin ${x.falta}`
      : 'sentido' in x ? `${x.codigo} ${x.sentido}`
      : `${x.codigo} ${x.op} ${String(x.valor).replace('.', ',')}`,
    )
    .join('\n');
}
