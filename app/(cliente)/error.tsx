'use client';

import { ErrorPantalla } from '@/components/svi/estados';

export default function ErrorCliente({ reset }: { error: Error; reset: () => void }) {
  return <ErrorPantalla reset={reset} inicio="/cliente" />;
}
