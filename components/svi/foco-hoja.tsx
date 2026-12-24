'use client';
import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';

/**
 * Comportamiento de teclado de una ficha lateral abierta por URL: Escape la cierra (vuelve a `cerrar`),
 * el foco entra al panel al abrirla, Tab no se escapa a la lista de atrás, y al cerrarla el foco vuelve al
 * elemento que la abrió (la fila de la lista), si sigue en la página.
 */
export function FocoHoja({ cerrar }: { cerrar: string }) {
  const router = useRouter();
  const ancla = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    const panel = ancla.current?.closest('[role="dialog"]') as HTMLElement | null;
    if (panel && !panel.contains(document.activeElement)) {
      panel.setAttribute('tabindex', '-1');
      panel.focus({ preventScroll: true });
    }
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        router.push(cerrar, { scroll: false });
      } else if (e.key === 'Tab' && panel) {
        const f = [...panel.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')];
        if (!f.length) return;
        const [pri, ult] = [f[0], f[f.length - 1]];
        if (e.shiftKey && (document.activeElement === pri || document.activeElement === panel)) { e.preventDefault(); ult.focus(); }
        else if (!e.shiftKey && document.activeElement === ult) { e.preventDefault(); pri.focus(); }
      }
    };
    document.addEventListener('keydown', tecla);
    const href = antes?.getAttribute?.('href');
    return () => {
      document.removeEventListener('keydown', tecla);
      // La lista se vuelve a renderizar: buscamos el mismo enlace por su href.
      requestAnimationFrame(() => {
        const vuelta = (antes && antes.isConnected ? antes : href ? document.querySelector<HTMLElement>(`a[href="${CSS.escape(href)}"]`) : null);
        vuelta?.focus({ preventScroll: true });
      });
    };
  }, [cerrar, router]);
  return <span ref={ancla} hidden />;
}
