import Link from 'next/link';
import { notFound } from 'next/navigation';
import { sesionBodega } from '@/lib/auth';
import { et, fecha, litros, numero } from '@/lib/format';
import { Aviso, Vacio } from '@/components/ui';
import { Enviar } from '@/components/client';
import { borrarAnalisis, borrarMuestra, decidirCompraMuestra, evaluarMuestra, guardarPrecioMuestra, vincularLoteMuestra } from '../../acciones';
import { FormAnalisis, type Parametro } from '../../analisis/form-analisis';
import { datosFormulario } from '../../analisis/datos';
import { flecha, valorAnalisis } from '../../analisis/valor';
import { FormCata } from '../../catas/form-cata';
import { TablaCatas, type Cata } from '../../catas/tabla-catas';
import { FormMuestra } from '../form-muestra';
import { precioTexto, vino, type Muestra, type Precio } from '../tipos';
import { BotonValor } from '@/components/boton-valor';
import { Encabezado, Panel } from '@/components/svi/pagina';
import { tonoEstado } from '@/components/svi/tonos';
import { Insignia } from '@/components/svi/insignias';
import { TablaApilada } from '@/components/svi/tabla-apilada';
import { Campo } from '@/components/svi/hoja';

type Analisis = { id: string; numero: number; fecha_muestra: string; fecha_resultado: string | null; laboratorio: string | null; protocolo: string | null; notas: string | null; analisis_vino_valores: { parametro_id: string; valor: number }[] };
type Contraste = { parametro_id: string; codigo: string; nombre: string; unidad: string | null; decimales: number; valor_muestra: number; valor_lote: number | null; fecha_lote: string | null; diferencia: number | null; tolerancia: number | null; fuera_tolerancia: boolean };

function Dato({ t, children }: { t: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{t}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

export default async function FichaMuestra({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, interno, enologo, admin, operaBodega } = await sesionBodega();
  const [{ data: mm }, { data: pre }, { data: an }, { data: ca }, { data: pars }, { data: contraste }, { data: provs }, d] = await Promise.all([
    supabase.from('v_muestras_vino').select('*').eq('id', id).maybeSingle(),
    interno ? supabase.from('muestras_vino_precios').select('*').eq('muestra_id', id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from('analisis_vino').select('id,numero,fecha_muestra,fecha_resultado,laboratorio,protocolo,notas,analisis_vino_valores(parametro_id,valor)').eq('muestra_id', id).order('fecha_muestra', { ascending: false }).order('numero', { ascending: false }),
    supabase.from('catas').select('*').eq('muestra_id', id).order('fecha', { ascending: false }).order('numero', { ascending: false }),
    supabase.from('parametros_analisis').select('*').order('orden'),
    supabase.from('v_muestras_contraste').select('*').eq('muestra_id', id),
    enologo || admin ? supabase.rpc('propietarios_bodega') : Promise.resolve({ data: [] }),
    datosFormulario(supabase),
  ]);
  if (!mm) notFound();
  const m = mm as Muestra;
  const precio = (pre ?? undefined) as Precio | undefined;
  const parametros = (pars ?? []) as Parametro[];
  const analisis = (an ?? []) as Analisis[];
  const catas = ((ca ?? []) as Omit<Cata, 'catador_nombre' | 'lote_codigo' | 'vasija_codigo'>[]).map((c) => ({ ...c, catador_nombre: null, lote_codigo: '', vasija_codigo: null })) as Cata[];
  const valorEn = (a: Analisis, p: string) => a.analisis_vino_valores.find((v) => v.parametro_id === p)?.valor;
  const cols = parametros.filter((p) => analisis.some((a) => valorEn(a, p.id) != null));
  const abierta = ['recibida', 'aprobada', 'rechazada'].includes(m.estado);
  const ruta = `/bodega/muestras/${m.id}`;

  return (
    <>
      <Encabezado sobre="Bodega · Vino"
        titulo={`Muestra ${m.codigo}`}
        bajada={<><Link href="/bodega/muestras" className="link">← Muestras</Link> · <Insignia tono={tonoEstado(m.etapa)}>{et(m.etapa)}</Insignia> · {m.proveedor ?? 'Sin proveedor'} · {vino({ ...m, color: m.color ? et(m.color) : null })}</>}
      />
      <Aviso sp={sp} />

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel titulo="La oferta" className="lg:col-span-2">
          <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Dato t="Proveedor">{m.proveedor ?? '—'}</Dato>
            <Dato t="Vino">{vino({ ...m, color: m.color ? et(m.color) : null })}</Dato>
            <Dato t="Origen">{m.origen ?? '—'}</Dato>
            <Dato t="Litros ofrecidos"><span className="tabular-nums">{litros(m.litros_ofrecidos)}</span></Dato>
            <Dato t="Recibida">{fecha(m.fecha_recepcion)}{m.creado_por_nombre ? ` · ${m.creado_por_nombre}` : ''}</Dato>
            <Dato t="La oferta vence">{m.oferta_vence ? fecha(m.oferta_vence) : '—'}</Dato>
            <Dato t="Contramuestra en">{m.ubicacion ?? '—'}</Dato>
            {interno && <Dato t="Precio">{precioTexto(precio)}{precio?.condiciones && <div className="text-xs text-muted-foreground">{precio.condiciones}</div>}</Dato>}
            {m.descripcion && <div className="col-span-2 md:col-span-4"><Dato t="Descripción">{m.descripcion}</Dato></div>}
            {m.notas && <div className="col-span-2 md:col-span-4"><Dato t="Notas">{m.notas}</Dato></div>}
          </dl>
          {(enologo || admin) && m.estado !== 'comprada' && (
            <details className="mt-4">
              <summary className="cursor-pointer text-sm text-primary">Editar datos</summary>
              <div className="mt-3"><FormMuestra m={m} proveedores={(provs ?? []) as { id: string; nombre: string }[]} conPrecio={false} /></div>
            </details>
          )}
          {interno && (
            <details className="mt-3" open={!precio}>
              <summary className="cursor-pointer text-sm text-primary">{precio ? 'Cambiar precio' : 'Cargar precio'}</summary>
              <form action={guardarPrecioMuestra} className="mt-3 grid items-end gap-3 md:grid-cols-[10rem_7rem_1fr_auto]">
                <input type="hidden" name="muestra_id" value={m.id} />
                <Campo etiqueta="Precio por litro"><input name="precio_litro" inputMode="decimal" required defaultValue={precio?.precio_litro ?? ''} className="input w-full tabular-nums" /></Campo>
                <Campo etiqueta="Moneda"><select name="moneda" defaultValue={precio?.moneda ?? 'ARS'} className="input w-full"><option value="ARS">$ (ARS)</option><option value="USD">US$</option></select></Campo>
                <Campo etiqueta="Condiciones"><input name="condiciones" defaultValue={precio?.condiciones ?? ''} className="input w-full" placeholder="Plazo, flete, IVA…" /></Campo>
                <Enviar variante="secundario">Guardar precio</Enviar>
              </form>
              <p className="mt-1 text-xs text-muted-foreground">El precio lo ven solo los administradores: el enólogo califica sin conocerlo.</p>
            </details>
          )}
        </Panel>

        <Panel titulo="Resumen">
          <dl className="space-y-3">
            <Dato t="Análisis / catas">{m.analisis} / {m.catas}</Dato>
            <Dato t="Puntaje promedio">{m.puntaje != null ? numero(m.puntaje) : '—'}</Dato>
            <Dato t="Defectos en cata">{m.defectos.length ? m.defectos.map((x) => <span key={x} className="mr-1"><Insignia tono="peligro">{et(x)}</Insignia></span>) : 'Ninguno'}</Dato>
            <Dato t="Fuera de límites">
              {Object.keys(m.alertas).length
                ? Object.entries(m.alertas).map(([k, s]) => <span key={k} className="mr-2 text-destructive">{parametros.find((p) => p.codigo === k)?.nombre ?? k} {flecha(s)}</span>)
                : m.analisis ? 'Nada' : '—'}
            </Dato>
            {m.so2_molecular != null && <Dato t="SO₂ molecular">{valorAnalisis(m.so2_molecular, 2)} mg/L</Dato>}
          </dl>
          {enologo && ['recibida', 'rechazada'].includes(m.estado) && (
            <form action={borrarMuestra} className="mt-4">
              <input type="hidden" name="id" value={m.id} />
              <Enviar variante="peligro" confirmar="¿Borrar la muestra con sus análisis y catas?">Borrar muestra</Enviar>
            </form>
          )}
        </Panel>
      </div>

      <Panel titulo="Análisis de la muestra" id="analisis" className="mt-4">
        {!analisis.length ? (
          <Vacio>Todavía no se analizó.</Vacio>
        ) : (
          <TablaApilada>
            <thead><tr><th>Muestra</th><th>Laboratorio</th>{cols.map((p) => <th key={p.id} className="text-right">{p.nombre}{p.unidad && <div className="font-normal text-muted-foreground">{p.unidad}</div>}</th>)}<th></th></tr></thead>
            <tbody>
              {analisis.map((a, i) => (
                <tr key={a.id} className="align-top">
                  <td className="whitespace-nowrap">{fecha(a.fecha_muestra)}{a.notas && <div className="text-xs italic text-muted-foreground">{a.notas}</div>}</td>
                  <td className="text-xs">{a.laboratorio ?? '—'}{a.protocolo && <div className="text-muted-foreground">Prot. {a.protocolo}</div>}</td>
                  {cols.map((p) => {
                    const x = valorEn(a, p.id);
                    const s = i === 0 || !analisis.slice(0, i).some((b) => valorEn(b, p.id) != null) ? m.alertas[p.codigo] : undefined;
                    return (
                      <td key={p.id} className={`text-right tabular-nums ${s ? 'font-semibold text-destructive' : ''}`}>
                        {x != null ? valorAnalisis(x, p.decimales) : <span className="text-muted-foreground">—</span>}{s && <span className="ml-1 text-xs">{flecha(s)}</span>}
                      </td>
                    );
                  })}
                  <td>
                    {enologo && (
                      <form action={borrarAnalisis}>
                        <input type="hidden" name="id" value={a.id} />
                        <input type="hidden" name="volver" value={ruta} />
                        <Enviar variante="peligro" confirmar="¿Borrar este análisis?">Borrar</Enviar>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </TablaApilada>
        )}
        {operaBodega && abierta && (
          <details className="mt-4" open={!analisis.length}>
            <summary className="cursor-pointer text-sm text-primary">Cargar análisis</summary>
            <div className="mt-3">
              <FormAnalisis muestraId={m.id} vasijas={[]} parametros={parametros.filter((p) => !p.calculado)} laboratorios={d.laboratorios} volver={ruta} />
            </div>
          </details>
        )}
      </Panel>

      <Panel titulo="Catas de la muestra" id="catas" className="mt-4">
        {!catas.length ? <Vacio>Todavía no se cató.</Vacio> : <TablaCatas catas={catas} conLote={false} enologo={enologo} volver={ruta} />}
        {operaBodega && abierta && (
          <details className="mt-4" open={!catas.length && analisis.length > 0}>
            <summary className="cursor-pointer text-sm text-primary">Cargar cata</summary>
            <div className="mt-3"><FormCata muestraId={m.id} vasijas={[]} volver={ruta} /></div>
          </details>
        )}
      </Panel>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel titulo="Evaluación técnica (enólogo)">
          {m.evaluada_en && m.estado !== 'recibida' && (
            <p className="mb-3 text-sm">
              <Insignia tono={tonoEstado(m.estado === 'rechazada' ? 'rechazada' : 'aprobada')}>{m.estado === 'rechazada' ? 'Rechazada' : 'Aprobada'}</Insignia>
              {m.calificacion && <span className="ml-2 font-semibold">Calificación {m.calificacion}</span>}
              <span className="ml-2 text-muted-foreground">{m.evaluada_por_nombre} · {fecha(m.evaluada_en.slice(0, 10))}</span>
              {m.motivo_evaluacion && <span className="mt-1 block">{m.motivo_evaluacion}</span>}
            </p>
          )}
          {enologo && ['recibida', 'aprobada', 'rechazada'].includes(m.estado) ? (
            <form action={evaluarMuestra} className="space-y-3">
              <input type="hidden" name="id" value={m.id} />
              <div className="grid gap-3 md:grid-cols-[10rem_1fr]">
                <Campo etiqueta="Calificación" ayuda="A: muy buena · B: apta · C: solo para corte">
                  <select name="calificacion" defaultValue={m.calificacion ?? ''} className="input w-full">
                    <option value="">—</option><option value="A">A</option><option value="B">B</option><option value="C">C</option>
                  </select>
                </Campo>
                <Campo etiqueta="Fundamento" ayuda="Obligatorio para rechazar."><input name="motivo_evaluacion" defaultValue={m.motivo_evaluacion ?? ''} className="input w-full" placeholder="AV alta, buen color, apto para corte…" /></Campo>
              </div>
              <div className="flex flex-wrap gap-2">
                <BotonValor name="estado" value="aprobada" className="btn">Aprobar</BotonValor>
                <BotonValor name="estado" value="rechazada" className="btn-peligro">Rechazar</BotonValor>
                {m.estado !== 'recibida' && <BotonValor name="estado" value="recibida" className="btn-sec">Volver a evaluar</BotonValor>}
              </div>
              {!m.analisis && !m.catas && <p className="text-xs text-warning-foreground">Todavía no hay análisis ni catas de esta muestra.</p>}
            </form>
          ) : (
            !m.evaluada_en && <p className="text-sm text-muted-foreground">Pendiente de evaluación del enólogo.</p>
          )}
        </Panel>

        <Panel titulo="Decisión de compra (administración)">
          {(m.estado === 'comprada' || m.estado === 'descartada') && (
            <p className="mb-3 text-sm">
              <Insignia tono={tonoEstado(m.estado)}>{et(m.estado)}</Insignia>
              {m.litros_comprados != null && <span className="ml-2 font-semibold tabular-nums">{litros(m.litros_comprados)}</span>}
              <span className="ml-2 text-muted-foreground">{m.compra_por_nombre} · {m.compra_en ? fecha(m.compra_en.slice(0, 10)) : ''}</span>
              {m.motivo_compra && <span className="mt-1 block">{m.motivo_compra}</span>}
            </p>
          )}
          {admin && m.estado === 'aprobada' ? (
            <form action={decidirCompraMuestra} className="space-y-3">
              <input type="hidden" name="id" value={m.id} />
              <div className="grid gap-3 md:grid-cols-[10rem_1fr]">
                <Campo etiqueta="Litros a comprar"><input name="litros_comprados" inputMode="decimal" defaultValue={m.litros_ofrecidos} className="input w-full tabular-nums" /></Campo>
                <Campo etiqueta="Comentario" ayuda="Obligatorio para descartar."><input name="motivo_compra" className="input w-full" placeholder="Precio, plazo, para el corte X…" /></Campo>
              </div>
              <div className="flex gap-2">
                <BotonValor name="estado" value="comprada" className="btn">Comprar</BotonValor>
                <BotonValor name="estado" value="descartada" className="btn-sec">Descartar</BotonValor>
              </div>
            </form>
          ) : m.estado === 'aprobada' ? (
            <p className="text-sm text-muted-foreground">Aprobada por el enólogo: falta la decisión de un administrador.</p>
          ) : m.estado === 'recibida' ? (
            <p className="text-sm text-muted-foreground">Se decide cuando el enólogo la apruebe.</p>
          ) : m.estado === 'rechazada' ? (
            <p className="text-sm text-muted-foreground">Rechazada: no se compra.</p>
          ) : null}
        </Panel>
      </div>

      {m.estado === 'comprada' && (
        <Panel titulo="Vino recibido: ¿llegó lo mismo que la muestra?" id="contraste" className="mt-4">
          {m.lote_id ? (
            <p className="mb-3 text-sm">Entró como lote <Link href={`/bodega/lotes/${m.lote_id}`} className="link font-medium">{m.lote_codigo}</Link>. Se compara el último análisis de la muestra con el último del lote.</p>
          ) : (
            <p className="mb-3 text-sm text-muted-foreground">Cuando ingrese el vino, vinculá su lote y cargale un análisis para compararlo con la muestra.</p>
          )}
          {enologo && (
            <form action={vincularLoteMuestra} className="mb-4 flex flex-wrap items-end gap-2">
              <input type="hidden" name="id" value={m.id} />
              <Campo etiqueta="Lote del vino recibido">
                <select name="lote_id" defaultValue={m.lote_id ?? ''} className="input">
                  <option value="">— Sin vincular —</option>
                  {d.lotes.map((l) => <option key={l.id} value={l.id}>{l.codigo}{l.nombre ? ` · ${l.nombre}` : ''}</option>)}
                </select>
              </Campo>
              <Enviar variante="secundario">Guardar</Enviar>
            </form>
          )}
          {m.lote_id && (
            !(contraste ?? []).length ? (
              <Vacio>La muestra no tiene análisis para comparar.</Vacio>
            ) : (
              <TablaApilada>
                <thead><tr><th>Parámetro</th><th className="text-right">Muestra</th><th className="text-right">Vino recibido</th><th className="text-right">Diferencia</th><th className="text-right">Tolerancia</th><th></th></tr></thead>
                <tbody>
                  {((contraste ?? []) as Contraste[]).sort((a, b) => (parametros.findIndex((p) => p.id === a.parametro_id) - parametros.findIndex((p) => p.id === b.parametro_id))).map((c) => (
                    <tr key={c.parametro_id}>
                      <td>{c.nombre}{c.unidad && <span className="text-xs text-muted-foreground"> {c.unidad}</span>}</td>
                      <td className="text-right tabular-nums">{valorAnalisis(c.valor_muestra, c.decimales)}</td>
                      <td className="text-right tabular-nums">{c.valor_lote != null ? valorAnalisis(c.valor_lote, c.decimales) : <span className="text-muted-foreground">sin análisis</span>}</td>
                      <td className={`text-right tabular-nums ${c.fuera_tolerancia ? 'font-semibold text-destructive' : ''}`}>{c.diferencia != null ? `${c.diferencia > 0 ? '+' : ''}${valorAnalisis(c.diferencia, c.decimales)}` : '—'}</td>
                      <td className="text-right tabular-nums text-muted-foreground">{c.tolerancia != null ? `±${valorAnalisis(c.tolerancia, c.decimales)}` : '—'}</td>
                      <td>{c.valor_lote != null && (c.fuera_tolerancia ? <Insignia tono="peligro">Distinto</Insignia> : c.tolerancia != null ? <Insignia tono="ok">Coincide</Insignia> : null)}</td>
                    </tr>
                  ))}
                </tbody>
              </TablaApilada>
            )
          )}
        </Panel>
      )}
    </>
  );
}
