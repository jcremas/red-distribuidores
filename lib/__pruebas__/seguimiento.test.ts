import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seguimientoCliente, siguientePaso } from '../seguimiento.ts';

const base = { enviado_en: '2026-12-01T10:00:00Z', derivado_en: null, confirmado_en: null, entregado_en: null };

test('cada estado real ubica la etapa actual', () => {
  assert.equal(seguimientoCliente({ ...base, estado: 'enviado' }).actual, 0);
  assert.equal(seguimientoCliente({ ...base, estado: 'derivado', derivado_en: 'x' }).actual, 1);
  assert.equal(seguimientoCliente({ ...base, estado: 'confirmado' }).actual, 2);
  assert.equal(seguimientoCliente({ ...base, estado: 'entregado' }).actual, 3);
});

test('cancelado y rechazado cortan el recorrido en lo último registrado', () => {
  const c = seguimientoCliente({ ...base, estado: 'cancelado' });
  assert.equal(c.actual, 0);
  assert.equal(c.corte?.estado, 'cancelado');
  const r = seguimientoCliente({ ...base, estado: 'rechazado', derivado_en: 'x', rechazado_por: 'distribuidor', motivo_rechazo: 'Sin stock' });
  assert.equal(r.actual, 1);
  assert.match(r.corte!.texto, /distribuidor: Sin stock/);
  assert.equal(siguientePaso(r, 'D'), null);
});

test('estado desconocido no se asume rechazo ni avance', () => {
  const s = seguimientoCliente({ ...base, estado: 'otro' });
  assert.equal(s.actual, -1);
  assert.equal(s.corte?.texto, 'Estado: otro');
});

test('siguiente paso nombra al distribuidor', () => {
  assert.match(siguientePaso(seguimientoCliente({ ...base, estado: 'derivado' }), 'Distri SA')!, /Distri SA/);
  assert.equal(siguientePaso(seguimientoCliente({ ...base, estado: 'entregado' }), 'D'), null);
});
