'use client';

import { ErrorPantalla } from '@/components/svi/estados';

export default function ErrorApp({ reset }: { error: Error; reset: () => void }) {
  return <ErrorPantalla reset={reset} />;
}
