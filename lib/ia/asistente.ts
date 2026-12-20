import Anthropic from '@anthropic-ai/sdk';
import { PROMPT_ENOLOGO, VERSION_PROMPT } from './prompt-enologo';
import { ESQUEMA_RESPUESTA, type RespuestaIA } from './esquema';
import type { ContextoLote } from './contexto-lote';

export const MODELO_IA = 'claude-opus-5-5';

type Resultado =
  | { ok: true; respuesta: RespuestaIA; modelo: string; tokensEntrada: number; tokensSalida: number }
  | { ok: false; error: string; modelo?: string; tokensEntrada?: number; tokensSalida?: number };

export const iaConfigurada = () => !!process.env.ANTHROPIC_API_KEY;

/** Pide al asistente la lectura del lote. Nunca tira: devuelve el error para guardarlo en la consulta. */
export async function consultarAsistente(contexto: ContextoLote, pregunta: string | null): Promise<Resultado> {
  if (!iaConfigurada()) return { ok: false, error: 'Falta configurar la clave de la API de Claude (ANTHROPIC_API_KEY) en Vercel.' };
  const client = new Anthropic({ maxRetries: 2, timeout: 240_000 });
  try {
    const r = await client.beta.messages.create({
      model: MODELO_IA,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'high', format: { type: 'json_schema', schema: ESQUEMA_RESPUESTA } },
      system: PROMPT_ENOLOGO,
      messages: [
        {
          role: 'user',
          content:
            `Datos del lote (JSON):\n${JSON.stringify(contexto)}\n\n` +
            (pregunta ? `Pregunta del enólogo: ${pregunta}` : 'Sin pregunta puntual: hacé la lectura general del lote.'),
        },
      ],
    });
    const uso = { modelo: r.model, tokensEntrada: r.usage.input_tokens, tokensSalida: r.usage.output_tokens };
    if (r.stop_reason === 'refusal') return { ok: false, error: 'El asistente no respondió esta consulta.', ...uso };
    if (r.stop_reason === 'max_tokens') return { ok: false, error: 'La respuesta quedó cortada. Probá con una pregunta más puntual.', ...uso };
    const texto = r.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
    let respuesta: RespuestaIA;
    try {
      respuesta = JSON.parse(texto) as RespuestaIA;
    } catch {
      return { ok: false, error: 'La respuesta del asistente no se pudo leer.', ...uso };
    }
    return { ok: true, respuesta, ...uso };
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return { ok: false, error: 'La clave de la API de Claude no es válida.' };
    if (e instanceof Anthropic.RateLimitError) return { ok: false, error: 'La API de Claude está saturada: probá en unos minutos.' };
    if (e instanceof Anthropic.APIError) return { ok: false, error: `Error de la API de Claude (${e.status ?? 'sin código'}).` };
    return { ok: false, error: 'No se pudo conectar con el asistente.' };
  }
}

export { VERSION_PROMPT };
