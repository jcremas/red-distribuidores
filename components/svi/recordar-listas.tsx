'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';

// Fluidez F1: volver a una lista con los filtros, la búsqueda y la vista con que se dejó.
// Guarda la última URL (con ?…) de cada ruta en sessionStorage y, al tocar un enlace de vuelta
// ("← Pedidos", "Volver"…) que apunta a la ruta limpia, lleva a la URL guardada.
// No toca el menú ni los enlaces con parámetros propios. Sin ?ver/?nuevo: las fichas y altas no se reabren.
const CLAVE = 'svi-lista:';
const EFIMEROS = ['ver', 'nuevo', 'nueva', 'editar', 'ok', 'error', 'pago', 'hoja'];

export function RecordarListas() {
  const ruta = usePathname();
  const sp = useSearchParams();
  const router = useRouter();

  useEffect(() => {
    const p = new URLSearchParams(sp.toString());
    EFIMEROS.forEach((k) => p.delete(k));
    try {
      if (p.size) sessionStorage.setItem(CLAVE + ruta, `${ruta}?${p}`);
      else sessionStorage.removeItem(CLAVE + ruta);
    } catch {}
  }, [ruta, sp]);

  useEffect(() => {
    const alTocar = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest('a');
      const href = a?.getAttribute('href');
      if (!a || !href || !href.startsWith('/') || href.includes('?') || a.target) return;
      const texto = (a.textContent ?? '').trim();
      if (!texto.startsWith('←') && !/^volver\b/i.test(texto)) return;
      let guardada: string | null = null;
      try { guardada = sessionStorage.getItem(CLAVE + href); } catch {}
      if (!guardada || !guardada.startsWith(href + '?')) return;
      e.preventDefault();
      router.push(guardada);
    };
    document.addEventListener('click', alTocar, true);
    return () => document.removeEventListener('click', alTocar, true);
  }, [router]);

  return null;
}
