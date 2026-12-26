/** Datos de la versión, fijados al compilar (ver next.config.mjs). */
export const version = {
  numero: process.env.NEXT_PUBLIC_APP_VERSION ?? '',
  pr: process.env.NEXT_PUBLIC_APP_PR ?? '',
  commit: process.env.NEXT_PUBLIC_APP_COMMIT ?? '',
  rama: process.env.NEXT_PUBLIC_APP_RAMA ?? '',
  entorno: process.env.NEXT_PUBLIC_APP_ENTORNO ?? 'development',
  fecha: process.env.NEXT_PUBLIC_APP_FECHA ?? '',
};

/** Marca de la compilación: cambia con cada despliegue. */
export const huellaVersion = () => `${version.numero}-${version.commit}-${version.fecha}`;

/** "v1.1.0 · PR #3 · a1b2c3d · 15/12/2026 14:05" */
export function textoVersion() {
  const f = version.fecha
    ? new Date(version.fecha).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '';
  return [
    `v${version.numero}`,
    version.pr ? `PR #${version.pr}` : version.rama && version.rama !== 'main' ? version.rama : '',
    version.commit,
    f,
  ].filter(Boolean).join(' · ');
}

/** Preview de Vercel o desarrollo local: no es producción */
export const esPrueba = version.entorno !== 'production';
export const etiquetaEntorno = version.entorno === 'preview' ? 'Prueba' : version.entorno === 'development' ? 'Local' : '';
