import { NextResponse, type NextRequest } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';

// Vuelta de los links de email de Supabase Auth (recuperar contraseña). Acepta el flujo PKCE (?code=)
// y el de token (?token_hash=&type=). Abre la sesión y manda a `next` (solo rutas internas).
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const pedido = url.searchParams.get('next') ?? '/';
  const next = pedido.startsWith('/') && !pedido.startsWith('//') ? pedido : '/';
  const code = url.searchParams.get('code');
  const tokenHash = url.searchParams.get('token_hash');
  const type = url.searchParams.get('type') as EmailOtpType | null;
  const supabase = await createClient();
  const { error } = code
    ? await supabase.auth.exchangeCodeForSession(code)
    : tokenHash && type
      ? await supabase.auth.verifyOtp({ token_hash: tokenHash, type })
      : { error: new Error('Link incompleto') };
  const destino = url.clone();
  destino.search = '';
  if (error) {
    destino.pathname = '/login/recuperar';
    destino.searchParams.set('error', 'El link venció o ya se usó. Pedí uno nuevo.');
  } else {
    destino.pathname = next;
  }
  return NextResponse.redirect(destino);
}
