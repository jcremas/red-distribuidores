'use client';

import { useState } from 'react';
import { createClient as clienteNavegador } from '@/lib/supabase/browser';

/**
 * Sube un archivo a un bucket privado de Storage directo desde el navegador (sin pasar por el
 * servidor, así no hay límite de tamaño de las acciones) y deja la ruta en inputs ocultos:
 * "archivo", "nombre_archivo" y "tamano". Los permisos los controla Storage (solo internos suben).
 */
export function SubirArchivo({ bucket, maxMb = 50 }: { bucket: string; maxMb?: number }) {
  const [estado, setEstado] = useState<'vacio' | 'subiendo' | 'listo' | 'error'>('vacio');
  const [mensaje, setMensaje] = useState('');
  const [subido, setSubido] = useState<{ path: string; nombre: string; tamano: number } | null>(null);

  async function elegir(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    setSubido(null);
    if (!f) return setEstado('vacio');
    if (f.size > maxMb * 1024 * 1024) {
      setEstado('error');
      return setMensaje(`El archivo pesa más de ${maxMb} MB`);
    }
    setEstado('subiendo');
    setMensaje('Subiendo…');
    const limpio = f.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.\-]+/g, '_');
    const path = `${crypto.randomUUID()}/${limpio}`;
    const { error } = await clienteNavegador().storage.from(bucket).upload(path, f, { contentType: f.type || undefined });
    if (error) {
      setEstado('error');
      return setMensaje(`No se pudo subir: ${error.message}`);
    }
    setSubido({ path, nombre: f.name, tamano: f.size });
    setEstado('listo');
    setMensaje(`Listo: ${f.name} (${(f.size / 1024 / 1024).toFixed(1)} MB)`);
  }

  return (
    <div>
      <input type="file" onChange={elegir} className="block w-full text-sm" />
      <input type="hidden" name="archivo" value={subido?.path ?? ''} />
      <input type="hidden" name="nombre_archivo" value={subido?.nombre ?? ''} />
      <input type="hidden" name="tamano" value={subido?.tamano ?? ''} />
      {estado !== 'vacio' && (
        <p className={`mt-1 text-xs ${estado === 'error' ? 'text-destructive' : estado === 'listo' ? 'text-success' : 'text-muted-foreground'}`}>{mensaje}</p>
      )}
    </div>
  );
}
