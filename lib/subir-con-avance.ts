// Subida a Storage con avance real y cancelación (XMLHttpRequest contra la API REST de Storage, sin dependencias).
// Usa la sesión del usuario: Storage aplica las mismas políticas que con supabase-js.

export type Subida = { promesa: Promise<void>; cancelar: () => void };

export function subirConAvance(opc: {
  bucket: string; ruta: string; archivo: Blob; tipo: string; token: string;
  avance: (cargados: number) => void;
}): Subida {
  const xhr = new XMLHttpRequest();
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const url = `${base}/storage/v1/object/${opc.bucket}/${opc.ruta.split('/').map(encodeURIComponent).join('/')}`;
  const promesa = new Promise<void>((ok, mal) => {
    xhr.open('POST', url);
    xhr.setRequestHeader('Authorization', `Bearer ${opc.token}`);
    xhr.setRequestHeader('apikey', process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
    xhr.setRequestHeader('Content-Type', opc.tipo);
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.upload.onprogress = (e) => opc.avance(e.loaded);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) { opc.avance(opc.archivo.size); return ok(); }
      let m = `error ${xhr.status}`;
      try { const j = JSON.parse(xhr.responseText); m = j.message || j.error || m; } catch { /* texto plano */ }
      mal(new Error(m));
    };
    xhr.onerror = () => mal(new Error('sin conexión'));
    xhr.onabort = () => mal(new DOMException('cancelada', 'AbortError'));
    xhr.send(opc.archivo);
  });
  return { promesa, cancelar: () => xhr.abort() };
}
