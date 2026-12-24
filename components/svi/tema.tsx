'use client';
import { Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';


export function InterruptorTema() {
  const [oscuro, setOscuro] = useState(false);
  useEffect(() => setOscuro(document.documentElement.classList.contains('dark')), []);
  const cambiar = () => {
    const nuevo = !oscuro;
    document.documentElement.classList.toggle('dark', nuevo);
    try { localStorage.setItem('svi-tema', nuevo ? 'oscuro' : 'claro'); } catch {}
    setOscuro(nuevo);
  };
  return (
    <button type="button" onClick={cambiar} aria-label={oscuro ? 'Pasar a modo claro' : 'Pasar a modo oscuro'} title={oscuro ? 'Modo claro' : 'Modo oscuro'}
      className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {oscuro ? <Sun className="h-4 w-4" aria-hidden /> : <Moon className="h-4 w-4" aria-hidden />}
    </button>
  );
}
