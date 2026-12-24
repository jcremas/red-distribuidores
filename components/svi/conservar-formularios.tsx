'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';

// Fluidez F6: si una acción vuelve con ?error=, lo que la persona había escrito sigue en el formulario.
// Al enviar se guarda una copia de los campos visibles en sessionStorage (por ruta y número de formulario);
// si la pantalla vuelve con error se completan los campos que quedaron vacíos. Con ?ok o sin error se borra.
// No guarda contraseñas, archivos ni campos ocultos (los ocultos los arma cada componente).
const CLAVE = 'svi-form:';
const OMITIR = new Set(['password', 'file', 'hidden', 'submit', 'button', 'reset', 'image']);

type Copia = { i: number; ruta: string; campos: Record<string, string[] | boolean[]> };

export function ConservarFormularios() {
  const ruta = usePathname();
  const sp = useSearchParams();
  const error = sp.get('error');

  useEffect(() => {
    const alEnviar = (e: SubmitEvent) => {
      const f = e.target as HTMLFormElement;
      if (!(f instanceof HTMLFormElement) || f.method.toLowerCase() === 'get' || f.dataset.noConservar != null) return;
      const i = Array.from(document.forms).indexOf(f);
      const campos: Copia['campos'] = {};
      for (const el of Array.from(f.elements) as (HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement)[]) {
        if (!el.name || OMITIR.has((el as HTMLInputElement).type)) continue;
        if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) {
          (campos[el.name] ??= [] as boolean[]).push(el.checked as never);
        } else (campos[el.name] ??= [] as string[]).push(el.value as never);
      }
      try { sessionStorage.setItem(CLAVE + location.pathname, JSON.stringify({ i, ruta: location.pathname, campos })); } catch {}
    };
    document.addEventListener('submit', alEnviar, true);
    return () => document.removeEventListener('submit', alEnviar, true);
  }, []);

  useEffect(() => {
    let copia: Copia | null = null;
    try { copia = JSON.parse(sessionStorage.getItem(CLAVE + ruta) ?? 'null'); } catch {}
    if (!copia) return;
    if (!error) { try { sessionStorage.removeItem(CLAVE + ruta); } catch {} return; }
    const t = setTimeout(() => {
      const f = document.forms[copia!.i];
      if (!f) return;
      const vistos: Record<string, number> = {};
      for (const el of Array.from(f.elements) as (HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement)[]) {
        if (!el.name || OMITIR.has((el as HTMLInputElement).type) || !(el.name in copia!.campos)) continue;
        const n = (vistos[el.name] = (vistos[el.name] ?? -1) + 1);
        const v = copia!.campos[el.name][n];
        if (v === undefined) continue;
        if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) el.checked = Boolean(v);
        else if (el instanceof HTMLSelectElement || !el.value || el.value === el.defaultValue) el.value = String(v);
      }
    }, 50);
    return () => clearTimeout(t);
  }, [ruta, error]);

  return null;
}
