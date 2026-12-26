import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clasificarRespuesta, recursoDeUrl } from '../falla-carga.ts';

test('lo que es falla de carga y lo que no', () => {
  assert.equal(clasificarRespuesta(500, '57014'), 'tiempo');
  assert.equal(clasificarRespuesta(504), 'tiempo');
  assert.equal(clasificarRespuesta(503), 'servidor');
  assert.equal(clasificarRespuesta(429), 'servidor');
  // permisos, datos mal enviados y respuestas normales no se marcan
  for (const s of [200, 201, 204, 206, 400, 401, 403, 404, 406, 409]) assert.equal(clasificarRespuesta(s), null);
  assert.equal(clasificarRespuesta(403, '42501'), null);
});

test('recurso de la URL: solo la API de datos', () => {
  assert.equal(recursoDeUrl('https://x.supabase.co/rest/v1/v_saldos?select=*'), 'v_saldos');
  assert.equal(recursoDeUrl('https://x.supabase.co/rest/v1/rpc/resumen_cheques'), 'resumen_cheques');
  assert.equal(recursoDeUrl('https://x.supabase.co/auth/v1/user'), null);
  assert.equal(recursoDeUrl('https://x.supabase.co/storage/v1/object/sign/x'), null);
  assert.equal(recursoDeUrl('no es url'), null);
});
