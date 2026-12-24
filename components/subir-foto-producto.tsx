'use client';

import { ImagePlus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { createClient as clienteNavegador } from '@/lib/supabase/browser';

// Foto original del producto: se sube tal cual al bucket público "productos" (0050) desde el navegador
// y deja la ruta en el input oculto "imagen". Sin recortes ni retoques. Solo internos (Storage lo controla).
export function SubirFotoProducto({ actual }: { actual?: string | null }) {
  const [ruta, setRuta] = useState('');
  const [vista, setVista] = useState<string | null>(actual ?? null);
  const [quitar, setQuitar] = useState(false);
  const [msg, setMsg] = useState('');

  async function elegir(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) return setMsg('Usá una foto JPG, PNG o WebP.');
    if (f.size > 8 * 1024 * 1024) return setMsg('La foto pesa más de 8 MB.');
    setMsg('Subiendo…');
    const ext = f.type === 'image/png' ? 'png' : f.type === 'image/webp' ? 'webp' : 'jpg';
    const path = `${crypto.randomUUID()}.${ext}`;
    const { error } = await clienteNavegador().storage.from('productos').upload(path, f, { contentType: f.type });
    if (error) return setMsg(`No se pudo subir: ${error.message}`);
    setRuta(path);
    setQuitar(false);
    setVista(URL.createObjectURL(f));
    setMsg('Lista. Tocá Guardar para usarla.');
  }

  return (
    <div className="flex items-center gap-3">
      <div className="grid h-16 w-12 shrink-0 place-items-center overflow-hidden rounded-md border border-border bg-muted">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {vista && !quitar ? <img src={vista} alt="Foto del producto" className="h-full w-full object-contain" /> : <ImagePlus className="h-5 w-5 text-muted-foreground" aria-hidden />}
      </div>
      <div className="min-w-0 text-xs">
        <label className="link cursor-pointer">
          {vista && !quitar ? 'Cambiar foto' : 'Subir foto'}
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={elegir} className="sr-only" />
        </label>
        {vista && !quitar && actual && !ruta && (
          <button type="button" onClick={() => setQuitar(true)} className="ml-3 inline-flex items-center gap-1 text-muted-foreground hover:text-destructive">
            <Trash2 className="h-3.5 w-3.5" aria-hidden /> Quitar
          </button>
        )}
        {msg && <p role="status" className="mt-1 text-muted-foreground">{msg}</p>}
      </div>
      <input type="hidden" name="imagen" value={ruta} />
      {quitar && <input type="hidden" name="quitar_imagen" value="1" />}
    </div>
  );
}
