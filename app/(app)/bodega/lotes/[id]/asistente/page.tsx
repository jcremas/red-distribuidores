import Link from 'next/link';
import { notFound } from 'next/navigation';
import { sesionBodega } from '@/lib/auth';
import { et, fecha, fechaLocal, numero } from '@/lib/format';
import { Aviso, Vacio } from '@/components/ui';
import { Enviar } from '@/components/client';
import { iaConfigurada } from '@/lib/ia/asistente';
import type { RespuestaIA } from '@/lib/ia/esquema';
import { consultarAsistenteLote, crearOrdenAsistente, decidirConsultaIA, guardarConfigIA } from '../../../acciones';
import { BotonValor } from '@/components/boton-valor';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { tonoDeColor, tonoEstado } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';
import { Campo } from '@/components/svi/hoja';

// La consulta al asistente puede tardar un par de minutos.
export const maxDuration = 300;

type Consulta = {
  id: string; numero: number; pregunta: string | null; estado: string; respuesta: RespuestaIA | null; error: string | null;
  modelo: string | null; tokens_entrada: number | null; tokens_salida: number | null; decision: string; nota_decision: string | null;
  decidida_por_nombre: string | null; pedido_por_nombre: string | null; created_at: string;
};

const TONO_GRAVEDAD = { alta: 'rojo', media: 'ambar', baja: 'gris' } as const;
const hora = (t: string) => fechaLocal(t, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

function Respuesta({ c, loteId, enologo }: { c: Consulta; loteId: string; enologo: boolean }) {
  const r = c.respuesta!;
  return (
    <div className="space-y-4 text-sm">
      <p className="text-base leading-relaxed">{r.resumen}</p>
      {r.diagnostico.length > 0 && (
        <section>
          <h3 className="mb-2 font-semibold">Diagnóstico</h3>
          <ul className="space-y-2">
            {r.diagnostico.map((d, i) => (
              <li key={i}>
                <Insignia tono={tonoDeColor(TONO_GRAVEDAD[d.gravedad])}>{et(d.gravedad)}</Insignia> <span className="font-medium">{d.problema}</span>
                {d.evidencia && <div className="text-xs text-muted-foreground">{d.evidencia}</div>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {r.acciones.length > 0 && (
        <section>
          <h3 className="mb-2 font-semibold">Acciones sugeridas</h3>
          <ol className="space-y-3">
            {r.acciones.map((a, i) => (
              <li key={i} className="rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <span className="font-medium">{i + 1}. {a.titulo}</span> <Insignia tono={tonoEstado(a.prioridad)}>{et(a.prioridad)}</Insignia>{' '}
                    <span className="text-xs text-muted-foreground">{et(a.tipo_orden)}</span>
                  </div>
                  {enologo && (
                    <form action={crearOrdenAsistente}>
                      <input type="hidden" name="lote_id" value={loteId} />
                      <input type="hidden" name="consulta_id" value={c.id} />
                      <input type="hidden" name="accion" value={i} />
                      <Enviar variante="secundario">Crear orden</Enviar>
                    </form>
                  )}
                </div>
                <p className="mt-1">{a.detalle}</p>
                {a.ensayo_previo && <p className="mt-1 text-xs"><span className="font-medium">Ensayo previo:</span> {a.ensayo_previo}</p>}
                {a.verificar && <p className="mt-1 text-xs"><span className="font-medium">Verificar:</span> {a.verificar}</p>}
              </li>
            ))}
          </ol>
        </section>
      )}
      <div className="grid gap-4 md:grid-cols-3">
        {r.analisis_sugeridos.length > 0 && (
          <section>
            <h3 className="mb-1 font-semibold">Análisis a pedir</h3>
            <ul className="list-disc space-y-1 pl-5">{r.analisis_sugeridos.map((x, i) => <li key={i}><span className="font-medium">{x.parametro}</span>: {x.motivo}</li>)}</ul>
          </section>
        )}
        {r.no_hacer.length > 0 && (
          <section>
            <h3 className="mb-1 font-semibold text-destructive">Qué no hacer</h3>
            <ul className="list-disc space-y-1 pl-5">{r.no_hacer.map((x, i) => <li key={i}>{x}</li>)}</ul>
          </section>
        )}
        {r.datos_faltantes.length > 0 && (
          <section>
            <h3 className="mb-1 font-semibold">Datos que faltan</h3>
            <ul className="list-disc space-y-1 pl-5">{r.datos_faltantes.map((x, i) => <li key={i}>{x}</li>)}</ul>
          </section>
        )}
      </div>
      <p className="text-xs text-muted-foreground">Confianza del asistente: {et(r.confianza)}. Orientativo: lo decide el enólogo; las dosis son rangos para ensayar y las prácticas se confirman con la normativa del INV.</p>
      {enologo ? (
        <form action={decidirConsultaIA} className="flex flex-wrap items-end gap-2 border-t border-border pt-3">
          <input type="hidden" name="id" value={c.id} />
          <input type="hidden" name="lote_id" value={loteId} />
          <Campo etiqueta="¿Sirvió? (ayuda a evaluar el asistente)" className="min-w-64 flex-1">
            <input name="nota_decision" defaultValue={c.nota_decision ?? ''} className="input w-full" placeholder="Comentario opcional: qué estuvo bien o mal" />
          </Campo>
          <BotonValor name="decision" value="util" className={c.decision === 'util' ? 'btn' : 'btn-sec'}>Sirvió</BotonValor>
          <BotonValor name="decision" value="no_util" className={c.decision === 'no_util' ? 'btn' : 'btn-sec'}>No sirvió</BotonValor>
        </form>
      ) : (
        c.decision !== 'pendiente' && <p className="text-xs">{c.decision === 'util' ? 'Le sirvió' : 'No le sirvió'} a {c.decidida_por_nombre}{c.nota_decision ? `: ${c.nota_decision}` : ''}</p>
      )}
    </div>
  );
}

export default async function AsistenteLote({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, enologo, admin } = await sesionBodega();
  const [{ data: l }, { data: cs }, { data: cfg }, { count: hoy24 }] = await Promise.all([
    supabase.from('v_lotes').select('id,codigo,nombre,estado,color').eq('id', id).maybeSingle(),
    supabase.from('v_consultas_ia_bodega').select('*').eq('lote_id', id).order('created_at', { ascending: false }).limit(30),
    supabase.from('config_ia_bodega').select('activo,consultas_por_dia').maybeSingle(),
    supabase.from('consultas_ia_bodega').select('id', { count: 'exact', head: true }).gt('created_at', new Date(Date.now() - 864e5).toISOString()),
  ]);
  if (!l) notFound();
  const consultas = (cs ?? []) as Consulta[];
  const configurada = iaConfigurada();
  const quedan = cfg ? Math.max(0, cfg.consultas_por_dia - (hoy24 ?? 0)) : 0;
  const ruta = `/bodega/lotes/${l.id}/asistente`;

  return (
    <>
      <Encabezado sobre="Bodega · Vino"
        titulo={`Asistente · Lote ${l.codigo}`}
        bajada={<><Link href={`/bodega/lotes/${l.id}`} className="link">← Volver al lote</Link> · Lee los análisis, las catas, el SO₂, las recomendaciones de las reglas y los movimientos del lote, y sugiere qué hacer. Orienta: decide el enólogo.</>}
      />
      <Aviso sp={sp} />

      <Panel titulo="Nueva consulta" className="mb-4">
        {!configurada ? (
          <p className="text-sm text-muted-foreground">
            Falta configurar la clave de la API de Claude. Un administrador la crea en platform.claude.com (API Keys) y la carga en Vercel →
            Settings → Environment Variables como <code>ANTHROPIC_API_KEY</code> (Production y Preview); después hay que volver a desplegar.
          </p>
        ) : !cfg?.activo ? (
          <p className="text-sm text-muted-foreground">El asistente está desactivado.</p>
        ) : !enologo ? (
          <p className="text-sm text-muted-foreground">Al asistente lo consulta el enólogo. Acá podés ver sus consultas.</p>
        ) : (
          <form action={consultarAsistenteLote} className="space-y-3">
            <input type="hidden" name="lote_id" value={l.id} />
            <Campo etiqueta="Pregunta (opcional)" ayuda="Sin pregunta, hace una lectura general del lote.">
              <textarea name="pregunta" rows={3} maxLength={2000} className="input w-full" placeholder="¿Cómo bajo la volátil sin afectar el aroma? ¿Está listo para fraccionar? ¿Por qué se frenó la fermentación?" />
            </Campo>
            <div className="flex flex-wrap items-center gap-3">
              <Enviar>Consultar al asistente</Enviar>
              <span className="text-xs text-muted-foreground">Tarda uno o dos minutos. Quedan {numero(quedan)} de {numero(cfg.consultas_por_dia)} consultas en las últimas 24 h. Se envían solo datos técnicos del lote (sin nombres ni precios).</span>
            </div>
          </form>
        )}
      </Panel>

      {!consultas.length ? (
        <Panel><Vacio>Todavía no se consultó al asistente por este lote.</Vacio></Panel>
      ) : (
        consultas.map((c, i) => (
          <Panel key={c.id} className="mb-4"
            titulo={<>Consulta Nº {c.numero} · {hora(c.created_at)}{c.pedido_por_nombre ? ` · ${c.pedido_por_nombre}` : ''}</>}
            accion={c.estado === 'error' ? <Insignia tono="peligro">Error</Insignia> : c.estado === 'en_curso' ? <Insignia tono="alerta">Sin terminar</Insignia> : c.decision !== 'pendiente' ? <Insignia tono={tonoDeColor(c.decision === 'util' ? 'verde' : 'gris')}>{c.decision === 'util' ? 'Sirvió' : 'No sirvió'}</Insignia> : undefined}>
            {c.pregunta && <p className="mb-3 rounded-lg bg-muted/50 p-3 text-sm italic">“{c.pregunta}”</p>}
            {c.estado === 'error' ? (
              <p className="text-sm text-destructive">{c.error}</p>
            ) : c.estado === 'en_curso' ? (
              <p className="text-sm text-muted-foreground">La consulta no terminó (se cortó la conexión o se pasó el tiempo).</p>
            ) : i === 0 ? (
              <Respuesta c={c} loteId={l.id} enologo={enologo} />
            ) : (
              <details>
                <summary className="cursor-pointer text-sm text-primary">{c.respuesta?.resumen.slice(0, 160)}…</summary>
                <div className="mt-3"><Respuesta c={c} loteId={l.id} enologo={enologo} /></div>
              </details>
            )}
            {c.tokens_entrada != null && <p className="mt-2 text-right text-xs text-muted-foreground">{c.modelo} · {numero(c.tokens_entrada)} + {numero(c.tokens_salida)} tokens</p>}
          </Panel>
        ))
      )}

      {admin && cfg && (
        <Panel titulo="Configuración del asistente (administrador)">
          <form action={guardarConfigIA} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="volver" value={ruta} />
            <label className="flex h-9 items-center gap-2 text-sm"><input type="checkbox" name="activo" defaultChecked={cfg.activo} /> Activo</label>
            <Campo etiqueta="Tope de consultas en 24 h"><input name="consultas_por_dia" inputMode="numeric" defaultValue={cfg.consultas_por_dia} className="input w-28 tabular-nums" /></Campo>
            <Enviar variante="secundario">Guardar</Enviar>
          </form>
        </Panel>
      )}
    </>
  );
}
