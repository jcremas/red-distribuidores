'use client';

import { useEffect, useRef, useState } from 'react';
import { createClient as clienteNavegador } from '@/lib/supabase/browser';

const TIPOS = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/heic', 'application/pdf'];
const MAX_MB = 10;

/**
 * Comprobante del pago (opcional): elegir un archivo o pegar una imagen (Ctrl+V / Cmd+V) mientras
 * el formulario está abierto. Se sube al bucket privado `comprobantes` en la carpeta del usuario y
 * deja la ruta en el input oculto "comprobante_archivo".
 */
export function ComprobantePago({ usuario }: { usuario: string }) {
  const [path, setPath] = useState('');
  const [vista, setVista] = useState<string | null>(null);
  const [nombre, setNombre] = useState('');
  const [estado, setEstado] = useState<'vacio' | 'subiendo' | 'listo' | 'error'>('vacio');
  const [mensaje, setMensaje] = useState('');
  const archivoRef = useRef<HTMLInputElement>(null);

  async function subir(f: File) {
    if (!TIPOS.includes(f.type)) {
      setEstado('error');
      return setMensaje('Solo imágenes (JPG, PNG, WEBP) o PDF');
    }
    if (f.size > MAX_MB * 1024 * 1024) {
      setEstado('error');
      return setMensaje(`El archivo pesa más de ${MAX_MB} MB`);
    }
    setEstado('subiendo');
    setMensaje('Subiendo…');
    const ext = (f.name.split('.').pop() || f.type.split('/')[1] || 'img').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5);
    const ruta = `${usuario}/${crypto.randomUUID()}.${ext}`;
    const { error } = await clienteNavegador().storage.from('comprobantes').upload(ruta, f, { contentType: f.type });
    if (error) {
      setEstado('error');
      return setMensaje(`No se pudo subir: ${error.message}`);
    }
    setPath(ruta);
    setNombre(f.name || 'imagen pegada');
    setVista(f.type.startsWith('image/') ? URL.createObjectURL(f) : null);
    setEstado('listo');
    setMensaje('');
  }

  useEffect(() => {
    function pegar(e: ClipboardEvent) {
      const f = Array.from(e.clipboardData?.files ?? []).find((x) => TIPOS.includes(x.type));
      if (!f) return;
      e.preventDefault();
      subir(f);
    }
    window.addEventListener('paste', pegar);
    return () => window.removeEventListener('paste', pegar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function quitar() {
    setPath('');
    setVista(null);
    setNombre('');
    setEstado('vacio');
    if (archivoRef.current) archivoRef.current.value = '';
  }

  return (
    <div className="rounded-lg border border-dashed border-border p-3">
      <input type="hidden" name="comprobante_archivo" value={path} />
      {estado === 'listo' ? (
        <div className="flex items-center gap-3">
          {vista ? <img src={vista} alt="Comprobante" className="h-16 w-16 rounded object-cover" /> : <span className="text-2xl">📄</span>}
          <div className="text-sm">
            <div className="text-success">Comprobante adjunto</div>
            <div className="text-xs text-muted-foreground">{nombre}</div>
          </div>
          <button type="button" onClick={quitar} className="ml-auto text-xs text-muted-foreground hover:underline">Quitar</button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <input ref={archivoRef} type="file" accept={TIPOS.join(',')} onChange={(e) => e.target.files?.[0] && subir(e.target.files[0])} className="text-sm" />
          <span className="text-xs text-muted-foreground">o pegá la imagen con Ctrl+V (opcional)</span>
          {mensaje && <span className={`w-full text-xs ${estado === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}>{mensaje}</span>}
        </div>
      )}
    </div>
  );
}
