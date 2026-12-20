// Service worker de la app (carga sin conexión de la bodega, 0033).
// - Páginas de /bodega: primero la red; si no hay señal, la última copia guardada.
// - Archivos estáticos de la app: primero la copia guardada.
// - Nada más se guarda (ni POST, ni otras páginas, ni la base). Al entrar al login se
//   borran las páginas guardadas (por si el teléfono es compartido).
const PAGINAS = 'bodega-paginas-v1';
const ESTATICOS = 'app-estaticos-v1';

const SIN_SENAL = `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sin conexión</title><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:3rem auto;padding:0 1rem;color:#262626">
<h1 style="font-size:1.25rem">Sin conexión</h1>
<p>Esta página no está guardada en el teléfono. Las páginas de bodega que abriste con señal (mapa, fermentaciones, pesadas, barricas, inventario, registrar movimiento) se pueden usar sin conexión: lo que cargues se guarda y se envía solo cuando vuelva la señal.</p>
<p><a href="/bodega">Ir al mapa de la bodega</a> · <a href="/bodega/sin-conexion">Ver las cargas guardadas</a></p></body></html>`;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      const claves = await caches.keys();
      await Promise.all(claves.filter((k) => k !== PAGINAS && k !== ESTATICOS).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === '/login' || url.pathname.startsWith('/login/') || url.pathname.startsWith('/auth/')) {
    e.waitUntil(caches.delete(PAGINAS));
    return;
  }
  if (url.pathname.startsWith('/_next/static/') || /^\/(icon\.png|logo-descomunal\.png)$/.test(url.pathname)) {
    e.respondWith(primeroGuardado(req));
    return;
  }
  if (url.pathname === '/bodega' || url.pathname.startsWith('/bodega/')) {
    e.respondWith(primeroRed(req));
  }
});

async function primeroGuardado(req) {
  const c = await caches.open(ESTATICOS);
  const hit = await c.match(req);
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok) c.put(req, r.clone());
  return r;
}

async function primeroRed(req) {
  const c = await caches.open(PAGINAS);
  try {
    const r = await fetch(req);
    // solo respuestas buenas de la propia página (no redirecciones al login)
    if (r.ok && !r.redirected && r.type === 'basic') c.put(req, r.clone());
    return r;
  } catch (err) {
    const hit = await c.match(req);
    if (hit) return hit;
    if (req.mode === 'navigate') return new Response(SIN_SENAL, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    throw err;
  }
}
