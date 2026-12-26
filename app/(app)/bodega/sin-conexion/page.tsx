import { sesionBodega } from '@/lib/auth';

import { ListaCola } from '@/components/sin-conexion';
import { Encabezado, Panel } from '@/components/svi/pagina';

export default async function SinConexion() {
  await sesionBodega();
  return (
    <>
      <Encabezado sobre="Bodega · Gestión" titulo="Cargas sin conexión" bajada="Lo que se cargó en este teléfono sin señal y todavía no llegó a la base." />
      <Panel className="mb-6">
        <ListaCola />
      </Panel>
      <Panel titulo="Cómo funciona">
        <ul className="list-disc space-y-1 pl-5 text-sm text-foreground/80">
          <li>Abrí con señal las páginas que vas a usar en la nave o en el viñedo: quedan guardadas en el teléfono.</li>
          <li>Sin señal, los controles de fermentación, las pesadas, los movimientos, los rellenos y las mediciones del inventario se guardan en el teléfono (abajo aparece el aviso).</li>
          <li>Cuando vuelve la señal se envían solos, en orden. Si un envío se corta a mitad de camino, al repetirse no se duplica.</li>
          <li>Si la base rechaza una carga (por ejemplo, no hay lugar en la vasija), queda acá con el motivo: corregila cargándola de nuevo y descartá la vieja.</li>
          <li>La cola es de tu usuario y de este teléfono. Lo que queda acá todavía no está registrado: no borres los datos del navegador hasta que se envíe.</li>
        </ul>
      </Panel>
    </>
  );
}
