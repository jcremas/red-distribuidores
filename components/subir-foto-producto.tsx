'use client';

import { ImagePlus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { createClient as clienteNavegador } from '@/lib/supabase/browser';
import { achicarFoto, tamano } from '@/lib/achicar-foto';

// Foto original del producto: se achica en el navegador (lib/achicar-foto.ts: hasta 1600 px, WebP alta calidad) y se sube al bucket público "productos" (0050)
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
    if (f.size > 40 * 1024 * 1024) return setMsg('La foto pesa más de 40 MB.');
    setMsg('Preparando la foto…');
    const { archivo, tipo, ext, achicada } = await achicarFoto(f);
    if (archivo.size > 8 * 1024 * 1024) return setMsg('Aun achicada, la foto pesa más de 8 MB. Probá con otra.');
    setMsg('Subiendo…');
    const path = `${crypto.randomUUID()}.${ext}`;
    const { error } = await clienteNavegador().storage.from('productos').upload(path, archivo, { contentType: tipo });
    if (error) return setMsg(`No se pudo subir: ${error.message}`);
    setRuta(path);
    setQuitar(false);
    setVista(URL.createObjectURL(archivo));
    setMsg(`Lista${achicada ? ` (de ${tamano(f.size)} a ${tamano(archivo.size)})` : ''}. Tocá Guardar para usarla.`);
  }

  const hay = vista && !quitar;
  return (
    <div className="flex items-start gap-3">
      <div className="grid h-20 w-14 shrink-0 place-items-center overflow-hidden rounded-md border border-border bg-card">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {hay ? <img src={vista!} alt="Foto del producto" className="h-full w-full object-contain" /> : <ImagePlus className="h-5 w-5 text-muted-foreground" aria-hidden />}
      </div>
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap gap-2">
          <label className="btn-sec cursor-pointer focus-within:ring-2 focus-within:ring-ring">
            {hay ? 'Cambiar foto' : 'Subir foto'}
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={elegir} className="sr-only" />
          </label>
          {hay && actual && !ruta && (
            <button type="button" onClick={() => setQuitar(true)} className="btn-sec inline-flex items-center gap-1 text-muted-foreground hover:text-destructive">
              <Trash2 className="h-3.5 w-3.5" aria-hidden /> Quitar
            </button>
          )}
          {quitar && <button type="button" onClick={() => setQuitar(false)} className="btn-sec">No quitar</button>}
        </div>
        <p role="status" className="text-xs text-muted-foreground">{msg || (quitar ? 'Se quita al tocar Guardar.' : 'JPG, PNG o WebP. Se achica sola al subir.')}</p>
      </div>
      <input type="hidden" name="imagen" value={ruta} />
      {quitar && <input type="hidden" name="quitar_imagen" value="1" />}
    </div>
  );
}
