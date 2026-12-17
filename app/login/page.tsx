import Image from 'next/image';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { Enviar } from '@/components/client';
import { textoVersion } from '@/lib/version';

// Casilla a la que escriben los que todavía no tienen usuario (queda visible en la página de login)
const EMAIL_ACCESO = 'PENDIENTE@descomunal';
const ASUNTO = 'Solicitud de acceso a la Red Descomunal';
const CUERPO = [
  'Hola, quiero acceso a la Red Descomunal.',
  '',
  'Nombre y apellido:',
  'Empresa / comercio:',
  'CUIT:',
  'Soy: distribuidor / cliente (vinoteca, restaurante, almacén) / otro',
  'Si soy cliente, mi distribuidor es:',
  'Localidad:',
  'Teléfono:',
].join('\n');
const MAILTO = `mailto:${EMAIL_ACCESO}?subject=${encodeURIComponent(ASUNTO)}&body=${encodeURIComponent(CUERPO)}`;

async function ingresar(formData: FormData) {
  'use server';
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: String(formData.get('email')).trim(),
    password: String(formData.get('password')),
  });
  if (error) redirect('/login?error=' + encodeURIComponent('Email o contraseña incorrectos'));
  redirect('/');
}

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center bg-tinta p-6">
      <form action={ingresar} className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-8 shadow-xl">
        <div className="flex flex-col items-center text-center">
          <Image src="/logo-descomunal.png" alt="Descomunal" width={72} height={72} priority />
          <div className="mt-3 text-xs font-semibold uppercase tracking-[0.2em] text-vino">Descomunal</div>
          <h1 className="mt-1 text-xl font-semibold text-tinta">Red de Distribuidores</h1>
        </div>
        {sp.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{sp.error}</p>}
        <input name="email" type="email" required placeholder="Email" className="input w-full" autoComplete="email" />
        <input name="password" type="password" required placeholder="Contraseña" className="input w-full" autoComplete="current-password" />
        <div className="[&>button]:w-full">
          <Enviar>Ingresar</Enviar>
        </div>
        <div className="border-t border-neutral-100 pt-4 text-center text-sm text-neutral-600">
          ¿Todavía no tenés acceso?{' '}
          <a href={MAILTO} className="font-medium text-vino underline underline-offset-2">
            Solicitalo por email
          </a>
          <div className="mt-1 text-xs text-neutral-400">{EMAIL_ACCESO}</div>
        </div>
        <p className="pt-2 text-center text-[10px] text-neutral-400">{textoVersion()}</p>
      </form>
    </main>
  );
}
