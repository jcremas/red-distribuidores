'use client';
import { useFormStatus } from 'react-dom';
import { BOTON } from './pagina';

/** Botón de envío con el estilo 3.0. */
export function EnviarSvi({ children, variante = 'primario' }: { children: React.ReactNode; variante?: keyof typeof BOTON }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={BOTON[variante]} disabled={pending}>
      {pending ? 'Guardando…' : children}
    </button>
  );
}
