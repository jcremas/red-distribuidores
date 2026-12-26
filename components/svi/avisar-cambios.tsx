'use client';

import { RefreshCw } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { huellaVersion } from '@/lib/version';

// Fluidez F8 sin costo extra: avisa "Hay cambios nuevos · Actualizar" sin mover la pantalla.
// Con la pestaña visible, cada 2 minutos y al volver a la pestaña (si estuvo oculta 1 minuto o más),
// pide la misma pantalla al servidor y compara el texto de su contenido con el de la primera vez.
// Lo que cambia solo con el paso del tiempo («hace 3 h») se marca con data-no-comparar.
// Nunca refresca solo: la persona decide. No usa Realtime ni cambia la base.
const CADA_MS = 120_000;
const AUSENCIA_MS = 60_000;

// Versión nueva: si la página que devuelve el servidor es de otra compilación que el código de esta pestaña
// (quedó abierta durante un despliegue), las pantallas pueden fallar al navegar. Se avisa y se recarga entera.
const versionDe = (doc: Document) => doc.querySelector('meta[name="svi-version"]')?.getAttribute('content') ?? null;

const huella = (html: string) => {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const v = versionDe(doc);
  if (v && v !== huellaVersion()) return { nueva: true as const };
  const main = doc.querySelector('main');
  main?.querySelectorAll('[data-no-comparar]').forEach((n) => n.remove()); // textos que cambian solos con la hora
  return main ? (main.textContent ?? '').replace(/\s+/g, ' ').trim() : null;
};

export function AvisarCambios() {
  const ruta = usePathname();
  const sp = useSearchParams();
  const router = useRouter();
  const [hay, setHay] = useState(false);
  const [nueva, setNueva] = useState(false);
  const base = useRef<string | null>(null);
  const oculta = useRef<number | null>(null);
  const clave = `${ruta}?${sp}`;

  useEffect(() => {
    setHay(false);
    base.current = null;
    let vivo = true;
    async function revisar() {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      try {
        const r = await fetch(location.href, { cache: 'no-store', credentials: 'same-origin' });
        if (!r.ok || r.redirected) return;
        const h = huella(await r.text());
        if (!vivo || h == null) return;
        if (typeof h === 'object') { setNueva(true); return; }
        if (base.current == null) base.current = h;
        else if (h !== base.current) setHay(true);
      } catch {}
    }
    const t0 = setTimeout(revisar, 4000); // la primera lectura fija el punto de partida
    const t = setInterval(revisar, CADA_MS);
    const alCambiar = () => {
      if (document.visibilityState === 'hidden') oculta.current = Date.now();
      else if (oculta.current && Date.now() - oculta.current >= AUSENCIA_MS) { oculta.current = null; revisar(); }
    };
    document.addEventListener('visibilitychange', alCambiar);
    return () => { vivo = false; clearTimeout(t0); clearInterval(t); document.removeEventListener('visibilitychange', alCambiar); };
  }, [clave]);

  if (nueva) return (
    <div role="status" className="svi-aviso fixed inset-x-0 top-3 z-50 mx-auto flex w-fit max-w-[calc(100%-1.5rem)] items-center gap-3 rounded-full border border-border bg-card px-4 py-2 text-sm text-foreground shadow-lift">
      Hay una versión nueva del sistema
      <button type="button" onClick={() => location.reload()} className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline">
        <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Actualizar
      </button>
    </div>
  );
  if (!hay) return null;
  return (
    <div role="status" className="svi-aviso fixed inset-x-0 top-3 z-50 mx-auto flex w-fit items-center gap-3 rounded-full border border-border bg-card px-4 py-2 text-sm text-foreground shadow-lift">
      Hay cambios nuevos
      <button type="button" onClick={() => { setHay(false); base.current = null; router.refresh(); }}
        className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline">
        <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Actualizar
      </button>
      <button type="button" onClick={() => setHay(false)} aria-label="Cerrar aviso" className="text-muted-foreground hover:text-foreground">×</button>
    </div>
  );
}
