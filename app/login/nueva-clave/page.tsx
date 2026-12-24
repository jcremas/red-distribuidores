import Image from 'next/image';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { Enviar } from '@/components/client';

// Se llega desde el link de recuperación (/auth/confirmar ya abrió la sesión).
async function guardar(f: FormData) {
  'use server';
  const p1 = String(f.get('password') ?? '');
  const volver = (e: string) => redirect('/login/nueva-clave?error=' + encodeURIComponent(e));
  if (p1.length < 8) volver('La contraseña debe tener al menos 8 caracteres');
  if (p1 !== String(f.get('password2') ?? '')) volver('Las contraseñas no coinciden');
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: p1 });
  if (error) volver(error.message);
  redirect('/');
}

export default async function NuevaClave({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return (
    <main className="flex min-h-screen items-center justify-center bg-sidebar p-6">
      <div className="w-full max-w-sm space-y-4 rounded-2xl bg-card p-8 shadow-xl">
        <div className="flex flex-col items-center text-center">
          <Image src="/logo-descomunal.png" alt="Descomunal" width={56} height={56} priority />
          <h1 className="mt-3 text-xl font-semibold text-foreground">Elegí tu nueva contraseña</h1>
          {user && <p className="mt-1 text-sm text-muted-foreground">{user.email}</p>}
        </div>
        {user ? (
          <form action={guardar} className="space-y-3">
            {sp.error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{sp.error}</p>}
            <input name="password" type="password" required minLength={8} placeholder="Nueva contraseña (mínimo 8)" className="input w-full" autoComplete="new-password" />
            <input name="password2" type="password" required minLength={8} placeholder="Repetila" className="input w-full" autoComplete="new-password" />
            <div className="[&>button]:w-full"><Enviar>Guardar y entrar</Enviar></div>
          </form>
        ) : (
          <p className="rounded-lg bg-warning/15 px-3 py-3 text-sm text-warning-foreground">
            El link venció o ya se usó. <Link href="/login/recuperar" className="font-medium underline">Pedí uno nuevo</Link>.
          </p>
        )}
      </div>
    </main>
  );
}
