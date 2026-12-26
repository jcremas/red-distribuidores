import Link from 'next/link';
import { sesionBodega } from '@/lib/auth';
import { Aviso } from '@/components/ui';
import { Importador, type Columna } from '@/components/importador-bodega';
import { importarSaldos, importarVasijas } from '../acciones';
import { Encabezado, Panel } from '@/components/svi/pagina';

const VASIJAS: Columna[] = [
  { clave: 'establecimiento', titulo: 'Establecimiento', obligatoria: true, ejemplo: ['Bodega Central', 'Bodega Central', 'Bodega Central'], ayuda: 'si no existe se crea' },
  { clave: 'sector', titulo: 'Sector', obligatoria: true, ejemplo: ['Nave 1', 'Nave 1', 'Sala de barricas'], ayuda: 'nave, sala…; si no existe se crea' },
  { clave: 'codigo', titulo: 'Código', obligatoria: true, ejemplo: ['P01', 'T05', 'B001'], ayuda: 'el que está pintado en la vasija; si ya existe se actualiza' },
  { clave: 'tipo', titulo: 'Tipo', ejemplo: ['pileta', 'tanque', 'barrica'], ayuda: 'pileta, tanque, barrica, huevo, bin, cisterna u otro' },
  { clave: 'capacidad_l', titulo: 'Capacidad (L)', obligatoria: true, ejemplo: ['20000', '10000', '225'] },
  { clave: 'material', titulo: 'Material', ejemplo: ['hormigón', 'acero inoxidable', 'roble'] },
  { clave: 'revestimiento', titulo: 'Revestimiento', ejemplo: ['epoxi', '', ''] },
  { clave: 'control_temperatura', titulo: 'Control de temperatura', ejemplo: ['no', 'sí', ''], ayuda: 'sí / no' },
  { clave: 'grupo', titulo: 'Grupo', ejemplo: ['', '', 'Francesas 2023'] },
  { clave: 'tonelero', titulo: 'Tonelero', ejemplo: ['', '', 'Taransaud'] },
  { clave: 'roble_origen', titulo: 'Origen del roble', ejemplo: ['', '', 'francés'] },
  { clave: 'tostado', titulo: 'Tostado', ejemplo: ['', '', 'medio'] },
  { clave: 'anio', titulo: 'Año', ejemplo: ['', '', '2023'] },
  { clave: 'usos', titulo: 'Usos', ejemplo: ['', '', '1'] },
  { clave: 'notas', titulo: 'Notas', ejemplo: ['', '', ''] },
];

const SALDOS: Columna[] = [
  { clave: 'vasija', titulo: 'Vasija', obligatoria: true, ejemplo: ['P01', 'B001', 'T05'], ayuda: 'código de una vasija ya cargada' },
  { clave: 'lote', titulo: 'Lote', ejemplo: ['MB-2025-01', 'MB-2025-01', ''], ayuda: 'el código que ya usan (opcional; si no, se pone solo). Mismo lote en varias filas = un lote repartido' },
  { clave: 'nombre', titulo: 'Nombre', ejemplo: ['Malbec Uco 2025', 'Malbec Uco 2025', 'Bonarda Pérez'], ayuda: 'obligatorio si no hay código de lote' },
  { clave: 'composicion', titulo: 'Composición', ejemplo: ['Malbec 2025 90; Cabernet Franc 2025 10', '', 'Bonarda 2025'], ayuda: 'varietal, año y % separados por ";" (un solo varietal = 100%)' },
  { clave: 'litros', titulo: 'Litros', obligatoria: true, ejemplo: ['15000', '220', '8000'] },
  { clave: 'color', titulo: 'Color', ejemplo: ['tinto', 'tinto', 'tinto'], ayuda: 'tinto, blanco, rosado o naranjo' },
  { clave: 'estado', titulo: 'Estado', ejemplo: ['en crianza', 'en crianza', 'vino nuevo'], ayuda: 'mosto, en fermentación, vino nuevo, en crianza, estabilizado o listo' },
  { clave: 'regimen', titulo: 'Régimen', ejemplo: ['propio', 'propio', 'terceros'], ayuda: 'propio, compra, terceros o granel (con dueño = terceros)' },
  { clave: 'dueno', titulo: 'Dueño', ejemplo: ['', '', 'Juan Pérez'], ayuda: 'solo vino de terceros: igual que en Proveedores' },
  { clave: 'tipificacion', titulo: 'Tipificación', ejemplo: ['Reserva', 'Reserva', ''] },
  { clave: 'notas', titulo: 'Notas', ejemplo: ['', '', ''] },
];

export default async function Importar({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; p?: string }> }) {
  const sp = await searchParams;
  const { enologo } = await sesionBodega();
  const p = sp.p === 'saldos' ? 'saldos' : 'vasijas';

  return (
    <>
      <Encabezado sobre="Bodega · Gestión"
        titulo="Importar planillas"
        bajada="Para arrancar: cargá de una vez las vasijas y el vino que ya hay en la bodega, desde las planillas del relevamiento"
      />
      <Aviso sp={sp} />
      {!enologo ? (
        <Panel><p className="text-sm text-muted-foreground">La importación la hace el enólogo (o un administrador).</p></Panel>
      ) : (
        <>
          <ol className="mb-4 grid gap-3 text-sm md:grid-cols-2">
            <li>
              <Link href="?p=vasijas" className={`block rounded-xl border p-4 ${p === 'vasijas' ? 'border-primary bg-accent' : 'border-border bg-card hover:border-primary/40'}`}>
                <div className="font-semibold">1. Vasijas</div>
                <div className="text-xs text-muted-foreground">Establecimiento, sector, código, tipo y capacidad de cada pileta, tanque y barrica.</div>
              </Link>
            </li>
            <li>
              <Link href="?p=saldos" className={`block rounded-xl border p-4 ${p === 'saldos' ? 'border-primary bg-accent' : 'border-border bg-card hover:border-primary/40'}`}>
                <div className="font-semibold">2. Vino que ya está en la bodega</div>
                <div className="text-xs text-muted-foreground">Qué lote hay en cada vasija, cuántos litros, su composición y de quién es.</div>
              </Link>
            </li>
          </ol>
          <Panel titulo={p === 'vasijas' ? 'Vasijas' : 'Saldos iniciales de vino'}>
            <p className="mb-4 text-sm text-muted-foreground">
              {p === 'vasijas'
                ? 'Descargá la plantilla, completala en Excel (una fila por vasija) y pegala o subila. Se puede importar varias veces: las vasijas con el mismo código se actualizan.'
                : 'Primero tienen que estar cargadas las vasijas. Cada lote entra con un movimiento "Saldo inicial" confirmado, con los mismos controles de siempre (capacidad, un lote por vasija, nunca dos dueños juntos). Un lote repartido en varias vasijas va en varias filas con el mismo código o nombre.'}
            </p>
            {p === 'vasijas' ? (
              <Importador key="vasijas" nombre="vasijas" columnas={VASIJAS} accion={importarVasijas} />
            ) : (
              <Importador key="saldos" nombre="saldos-iniciales" columnas={SALDOS} accion={importarSaldos} conFecha />
            )}
          </Panel>
        </>
      )}
    </>
  );
}
