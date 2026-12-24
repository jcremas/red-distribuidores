'use client';
import { fechaLocal } from '@/lib/format';

// Carga sin conexión de la bodega (0033).
// - FormOffline: un formulario normal; si no hay señal, en vez de enviarse guarda los datos
//   en una cola del teléfono (localStorage, por usuario) con un id_cliente nuevo.
// - ColaBodega: muestra el estado y reenvía la cola sola cuando vuelve la señal.
//   El reenvío es idempotente en la base (id_cliente), así que un corte a mitad no duplica.
// - RegistrarSW: el service worker guarda las páginas de bodega ya visitadas para abrirlas sin señal.
import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { sincronizarCargaBodega } from '@/app/(app)/bodega/acciones';

export type CargaPendiente = { id: string; tipo: string; etiqueta: string; campos: [string, string][]; creado: number; error?: string };

const EVENTO = 'cola-bodega';
const Usuario = createContext<string | null>(null);

/** Lo pone el layout para los usuarios de bodega: la cola es por usuario. */
export function ContextoCola({ uid, children }: { uid: string; children: React.ReactNode }) {
  return <Usuario.Provider value={uid}>{children}</Usuario.Provider>;
}
const clave = (uid: string) => `bodega-cola:${uid}`;

export function leerCola(uid: string): CargaPendiente[] {
  if (typeof window === 'undefined') return [];
  try {
    return JSON.parse(localStorage.getItem(clave(uid)) ?? '[]') as CargaPendiente[];
  } catch {
    return [];
  }
}
function guardarCola(uid: string, cola: CargaPendiente[]) {
  localStorage.setItem(clave(uid), JSON.stringify(cola));
  window.dispatchEvent(new Event(EVENTO));
}
export function quitarDeCola(uid: string, id: string) {
  guardarCola(uid, leerCola(uid).filter((c) => c.id !== id));
}
export function limpiarError(uid: string, id: string) {
  guardarCola(uid, leerCola(uid).map((c) => (c.id === id ? { ...c, error: undefined } : c)));
}

const nuevoId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const dos = (n: number) => String(n).padStart(2, '0');
function ahoraComo(tipo: 'datetime' | 'date' | 'time') {
  const d = new Date();
  const fecha = `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
  const hora = `${dos(d.getHours())}:${dos(d.getMinutes())}`;
  return tipo === 'date' ? fecha : tipo === 'time' ? hora : `${fecha}T${hora}`;
}

function useEnLinea() {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener('online', cb);
      window.addEventListener('offline', cb);
      return () => {
        window.removeEventListener('online', cb);
        window.removeEventListener('offline', cb);
      };
    },
    () => navigator.onLine,
    () => true,
  );
}

export function useCola(uid: string) {
  const [cola, setCola] = useState<CargaPendiente[]>([]);
  useEffect(() => {
    const leer = () => setCola(leerCola(uid));
    leer();
    window.addEventListener(EVENTO, leer);
    window.addEventListener('storage', leer);
    return () => {
      window.removeEventListener(EVENTO, leer);
      window.removeEventListener('storage', leer);
    };
  }, [uid]);
  return cola;
}

/**
 * Formulario que, sin señal, guarda la carga en el teléfono.
 * `ahora`: campos que, vacíos, se completan con el momento de la carga (si no, al enviarse más tarde tomarían esa hora).
 * `etiqueta`: texto para la cola; {campo} se reemplaza por lo cargado.
 */
export function FormOffline({
  action, tipo, etiqueta, ahora, className, children,
}: {
  action: (f: FormData) => void | Promise<void>;
  tipo: string;
  etiqueta: string;
  ahora?: Record<string, 'datetime' | 'date' | 'time'>;
  className?: string;
  children: React.ReactNode;
}) {
  const uid = useContext(Usuario);
  const [guardado, setGuardado] = useState<string | null>(null);
  const ref = useRef<HTMLFormElement>(null);

  function alEnviar(e: React.FormEvent<HTMLFormElement>) {
    if (navigator.onLine || !uid) return; // con señal, el envío normal
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    for (const [campo, t] of Object.entries(ahora ?? {})) {
      if (!String(fd.get(campo) ?? '').trim()) fd.set(campo, ahoraComo(t));
    }
    fd.set('id_cliente', nuevoId()); // cada carga encolada es única: dos toques = dos cargas
    const campos = [...fd.entries()].filter((x): x is [string, string] => typeof x[1] === 'string');
    const texto = etiqueta.replace(/\{(\w+)\}/g, (_, k: string) => String(fd.get(k) ?? '').trim() || '—');
    guardarCola(uid, [...leerCola(uid), { id: nuevoId(), tipo, etiqueta: texto, campos, creado: Date.now() }]);
    setGuardado(texto);
  }

  if (guardado) {
    return (
      <div className="rounded-lg border border-warning/40 bg-warning/15 px-3 py-2 text-sm text-warning-foreground">
        <b>Guardado en el teléfono:</b> {guardado}. Se envía solo cuando vuelva la señal.{' '}
        <button type="button" className="link" onClick={() => { setGuardado(null); ref.current?.reset(); }}>
          Cargar otro
        </button>
      </div>
    );
  }
  return (
    <form ref={ref} action={action} onSubmit={alEnviar} className={className}>
      {children}
    </form>
  );
}

/** Aviso de "sin conexión" y cola pendiente; reenvía sola al volver la señal. */
export function ColaBodega({ uid }: { uid: string }) {
  const enLinea = useEnLinea();
  const cola = useCola(uid);
  const router = useRouter();
  const [enviando, setEnviando] = useState(false);
  const corriendo = useRef(false);

  const enviar = useCallback(async () => {
    if (corriendo.current || !navigator.onLine) return;
    corriendo.current = true;
    setEnviando(true);
    let alguna = false;
    try {
      for (const c of leerCola(uid)) {
        if (c.error) continue; // las que dieron error esperan que alguien las mire
        let r: { ok?: string; error?: string };
        try {
          r = await sincronizarCargaBodega(c.tipo, c.campos);
        } catch {
          break; // sin red de nuevo: se sigue después
        }
        if (r.error) guardarCola(uid, leerCola(uid).map((x) => (x.id === c.id ? { ...x, error: r.error } : x)));
        else {
          quitarDeCola(uid, c.id);
          alguna = true;
        }
      }
    } finally {
      corriendo.current = false;
      setEnviando(false);
      if (alguna) router.refresh();
    }
  }, [uid, router]);

  useEffect(() => {
    if (enLinea) void enviar();
  }, [enLinea, enviar]);

  const pendientes = cola.filter((c) => !c.error).length;
  const conError = cola.length - pendientes;
  if (enLinea && !cola.length) return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-50 flex justify-center p-3 print:hidden">
      <div className={`flex flex-wrap items-center gap-3 rounded-full px-4 py-2 text-sm shadow-lg ${enLinea ? 'bg-card text-foreground ring-1 ring-border' : 'bg-warning/15 text-warning-foreground ring-1 ring-warning/40'}`}>
        {!enLinea && <span><b>Sin conexión.</b> Lo que cargues se guarda en el teléfono.</span>}
        {pendientes > 0 && <span>{pendientes} {pendientes === 1 ? 'carga' : 'cargas'} sin enviar{enviando ? ' · enviando…' : ''}</span>}
        {conError > 0 && <span className="text-destructive">{conError} con error</span>}
        {enLinea && pendientes > 0 && !enviando && (
          <button type="button" className="link" onClick={() => void enviar()}>Enviar ahora</button>
        )}
        {cola.length > 0 && <a href="/bodega/sin-conexion" className="link">Ver</a>}
      </div>
    </div>
  );
}

/** Lista de la cola, para revisar, reintentar o descartar. */
export function ListaCola() {
  const uid = useContext(Usuario) ?? '';
  const cola = useCola(uid);
  if (!cola.length) return <p className="py-6 text-center text-sm text-muted-foreground">No hay cargas guardadas en este teléfono.</p>;
  return (
    <ul className="divide-y divide-border">
      {cola.map((c) => (
        <li key={c.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
          <span className="font-medium">{c.etiqueta}</span>
          <span className="text-muted-foreground">{fechaLocal(c.creado)}</span>
          {c.error ? <span className="text-destructive">No se pudo registrar: {c.error}</span> : <span className="text-warning-foreground">Esperando señal</span>}
          <span className="ml-auto flex gap-3">
            {c.error && <button type="button" className="link" onClick={() => limpiarError(uid, c.id)}>Reintentar</button>}
            <button
              type="button"
              className="text-destructive hover:underline"
              onClick={() => { if (confirm('¿Descartar esta carga? No se va a registrar.')) quitarDeCola(uid, c.id); }}
            >
              Descartar
            </button>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function RegistrarSW() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
  }, []);
  return null;
}
