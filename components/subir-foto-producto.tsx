'use client';

import { ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { createClient as clienteNavegador } from '@/lib/supabase/browser';
import { achicarFoto, tamano } from '@/lib/achicar-foto';
import { EVENTO_FOTO } from '@/components/tienda/vista-previa-producto';

// Foto del producto: se achica en el navegador (lib/achicar-foto.ts: hasta 1600 px, WebP alta calidad) y se sube
// al bucket público "productos" (0050); deja la ruta en el input oculto "imagen". Sin recortes ni retoques.
// Solo internos (Storage lo controla). Avisa a la vista previa del formulario con el evento EVENTO_FOTO.
const TIPOS = /^image\/(jpeg|png|webp)$/;

function medidas(f: Blob): Promise<string> {
  return createImageBitmap(f).then((b) => { const t = `${b.width} × ${b.height} px`; b.close(); return t; }).catch(() => '');
}

export function SubirFotoProducto({ actual }: { actual?: string | null }) {
  const [ruta, setRuta] = useState('');
  const [vista, setVista] = useState<string | null>(actual ?? null);
  const [quitar, setQuitar] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState(false);
  const [subiendo, setSubiendo] = useState(false);
  const [encima, setEncima] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);

  const avisar = (url: string | null) => raiz.current?.closest('form')?.dispatchEvent(new CustomEvent(EVENTO_FOTO, { detail: url }));
  const fallo = (t: string) => { setError(true); setMsg(t); };

  async function subir(f: File) {
    setError(false);
    if (/heic|heif/i.test(f.type) || /\.(heic|heif)$/i.test(f.name)) return fallo('Es una foto HEIC (iPhone). Exportala como JPG o elegí «Más compatible» en Ajustes › Cámara › Formatos, y volvé a subirla.');
    if (!TIPOS.test(f.type)) return fallo('Ese archivo no es una foto JPG, PNG o WebP.');
    if (f.size > 40 * 1024 * 1024) return fallo(`La foto pesa ${tamano(f.size)}: el máximo es 40 MB.`);
    setSubiendo(true);
    setMsg('Preparando la foto…');
    const antes = await medidas(f);
    const { archivo, tipo, ext, achicada } = await achicarFoto(f);
    if (archivo.size > 8 * 1024 * 1024) { setSubiendo(false); return fallo('Aun achicada, la foto pesa más de 8 MB. Probá con otra.'); }
    setMsg('Subiendo…');
    const path = `${crypto.randomUUID()}.${ext}`;
    const { error: e } = await clienteNavegador().storage.from('productos').upload(path, archivo, { contentType: tipo });
    setSubiendo(false);
    if (e) return fallo(`No se pudo subir: ${e.message}. Probá de nuevo; lo demás del formulario no se pierde.`);
    const url = URL.createObjectURL(archivo);
    const despues = achicada ? await medidas(archivo) : antes;
    setRuta(path);
    setQuitar(false);
    setVista(url);
    avisar(url);
    setMsg(`Lista: ${tamano(f.size)}${antes ? `, ${antes}` : ''}${achicada ? ` → ${tamano(archivo.size)}${despues ? `, ${despues}` : ''}` : ''}. Tocá Guardar para usarla.`);
  }

  const elegir = (e: React.ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; if (f) subir(f); e.target.value = ''; };
  const soltar = (e: React.DragEvent) => { e.preventDefault(); setEncima(false); const f = e.dataTransfer.files?.[0]; if (f && !subiendo) subir(f); };

  const hay = vista && !quitar;
  return (
    <div ref={raiz}
      onDragOver={(e) => { e.preventDefault(); setEncima(true); }} onDragLeave={() => setEncima(false)} onDrop={soltar}
      className={`flex items-start gap-3 rounded-lg border border-dashed p-3 transition ${encima ? 'border-primary bg-primary/5' : 'border-border'}`}>
      <div className="grid h-24 w-20 shrink-0 place-items-center overflow-hidden rounded-md border border-border bg-gradient-to-b from-muted to-card">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {hay ? <img src={vista!} alt="Foto del producto" className="h-full w-full object-contain" /> : <ImagePlus className="h-5 w-5 text-muted-foreground" aria-hidden />}
      </div>
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap gap-2">
          <label className={`btn-sec cursor-pointer focus-within:ring-2 focus-within:ring-ring ${subiendo ? 'pointer-events-none opacity-60' : ''}`}>
            {subiendo ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
            {hay ? 'Cambiar foto' : 'Elegir foto'}
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={elegir} disabled={subiendo} className="sr-only" />
          </label>
          {hay && actual && !ruta && (
            <>
              <a href={actual} target="_blank" rel="noreferrer" className="btn-sec">Ver guardada</a>
              <button type="button" onClick={() => { setQuitar(true); avisar(null); }} className="btn-sec inline-flex items-center gap-1 text-muted-foreground hover:text-destructive">
                <Trash2 className="h-3.5 w-3.5" aria-hidden /> Quitar
              </button>
            </>
          )}
          {quitar && <button type="button" onClick={() => { setQuitar(false); avisar(actual ?? null); }} className="btn-sec">No quitar</button>}
        </div>
        <p role="status" className={`text-xs ${error ? 'font-medium text-destructive' : 'text-muted-foreground'}`}>
          {msg || (quitar ? 'Se quita al tocar Guardar: la tienda vuelve a mostrar la botella ilustrada.' : 'Arrastrala acá o elegila (en el celular, cámara o galería). JPG, PNG o WebP; se achica sola al subir, sin recortes.')}
        </p>
      </div>
      <input type="hidden" name="imagen" value={ruta} />
      {quitar && <input type="hidden" name="quitar_imagen" value="1" />}
    </div>
  );
}
