import Image from 'next/image';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { Enviar } from '@/components/client';
import { textoVersion } from '@/lib/version';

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
    <main className="flex min-h-screen items-center justify-center bg-sidebar p-6">
      <form action={ingresar} className="w-full max-w-sm space-y-4 rounded-2xl bg-card p-8 shadow-xl">
        <div className="flex flex-col items-center text-center">
          <Image src="/logo-descomunal.png" alt="Descomunal" width={72} height={72} priority />
          <div className="mt-3 text-xs font-semibold uppercase tracking-[0.2em] text-primary">Descomunal</div>
          <h1 className="mt-1 text-xl font-semibold text-foreground">Sistema Vitivinícola Integral</h1>
        </div>
        {sp.error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{sp.error}</p>}
        <input name="email" type="email" required placeholder="Email" className="input w-full" autoComplete="email" />
        <input name="password" type="password" required placeholder="Contraseña" className="input w-full" autoComplete="current-password" />
        <div className="[&>button]:w-full">
          <Enviar>Ingresar</Enviar>
        </div>
        <Link href="/login/recuperar" className="block text-center text-sm text-muted-foreground hover:underline">¿Olvidaste tu contraseña?</Link>
        <p className="text-center text-sm text-muted-foreground">
          ¿Todavía no tenés acceso?{' '}
          <Link href="/login/solicitar" className="font-medium text-primary hover:underline">Solicitalo</Link>
        </p>
        <p className="pt-2 text-center text-[10px] text-muted-foreground">{textoVersion()}</p>
      </form>
    </main>
  );
}
