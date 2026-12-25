import { test } from 'node:test';
import assert from 'node:assert/strict';
import { armarEscena, armarEscenaCorte, resumenEscena, type VasijaEscena } from '../escena-trasvase.ts';

// Casos sintéticos de presentación (operaciones-animadas.md), no datos de la bodega.
const V = new Map<string, VasijaEscena>([
  ['b1', { codigo: 'B-01', tipo: 'barrica', capacidad: 300, litros: 180 }],
  ['p1', { codigo: 'P-12', tipo: 'pileta', capacidad: 1000, litros: 200 }],
  ['t1', { codigo: 'T-01', tipo: 'tanque', capacidad: 500, litros: 100 }],
  ['t2', { codigo: 'T-02', tipo: 'tanque', capacidad: 500, litros: 80 }],
  ['x', { codigo: 'X-9', tipo: 'tanque', capacidad: null, litros: 0 }],
]);

test('trasiego sin merma: 180→120 L (40 %) y 200→260 L (26 %)', () => {
  const e = armarEscena([{ vasija_id: 'b1', lote: 'L26-0001', litros: 60 }], [{ vasija_id: 'p1', litros: 60 }], V);
  assert.equal(e.estado, 'ok');
  assert.deepEqual([e.origenes[0].antes, e.origenes[0].despues, e.origenes[0].pctDespues], [180, 120, 40]);
  assert.deepEqual([e.destinos[0].antes, e.destinos[0].despues, e.destinos[0].pctDespues], [200, 260, 26]);
  assert.equal(resumenEscena(e), 'B-01 pasa de 180 L a 120 L; P-12 pasa de 200 L a 260 L.');
});

test('previsualizar no cambia los datos de entrada', () => {
  const copia = JSON.stringify([...V]);
  armarEscena([{ vasija_id: 'b1', lote: 'L', litros: 60 }], [{ vasija_id: 'p1', litros: 60 }], V);
  assert.equal(JSON.stringify([...V]), copia);
});

test('corte: aportes 60 y 40 L → 60 % y 40 %, con el volumen previo del destino', () => {
  const e = armarEscena(
    [{ vasija_id: 't1', lote: 'L26-0001', litros: 60 }, { vasija_id: 't2', lote: 'L26-0002', litros: 40 }],
    [{ vasija_id: 'p1', litros: 100 }], V);
  assert.equal(e.estado, 'ok');
  assert.equal(e.total, 100);
  assert.deepEqual(e.aportes.map((a) => a.pct), [60, 40]);
  assert.equal(e.destinos[0].despues, 300);
});

test('selección vacía: no se dibuja transferencia', () => {
  const e = armarEscena([], [{ vasija_id: 'p1', litros: 60 }], V);
  assert.equal(e.estado, 'vacia');
  assert.equal(e.origenes.length + e.destinos.length, 0);
});

test('capacidad desconocida: sin niveles, nunca como cero', () => {
  const e = armarEscena([{ vasija_id: 'b1', lote: 'L', litros: 60 }], [{ vasija_id: 'x', litros: 60 }], V);
  assert.equal(e.estado, 'sin_datos');
  assert.equal(e.destinos[0].pctDespues, null);
});

test('destino sin lugar: inválida', () => {
  const e = armarEscena([{ vasija_id: 'p1', lote: 'L', litros: 150 }], [{ vasija_id: 'b1', litros: 150 }], V);
  assert.equal(e.estado, 'invalida');
  assert.match(e.motivo!, /No entra en B-01/);
});

test('más de lo que hay en el origen: inválida', () => {
  const e = armarEscena([{ vasija_id: 't2', lote: 'L', litros: 90 }], [{ vasija_id: 'p1', litros: 90 }], V);
  assert.equal(e.estado, 'invalida');
});

test('cantidad no válida y suma cero: inválida, sin dividir por cero', () => {
  for (const l of [0, -5, NaN]) {
    const e = armarEscena([{ vasija_id: 'b1', lote: 'L', litros: l }], [{ vasija_id: 'p1', litros: l }], V);
    assert.equal(e.estado, 'invalida');
    assert.deepEqual(e.aportes, []);
  }
});

test('lo que sale y entra no coincide: inválida', () => {
  const e = armarEscena([{ vasija_id: 'b1', lote: 'L', litros: 60 }], [{ vasija_id: 'p1', litros: 50 }], V);
  assert.equal(e.estado, 'invalida');
});

test('cambiar la selección cambia la firma (la escena se reinicia)', () => {
  const a = armarEscena([{ vasija_id: 'b1', lote: 'L', litros: 60 }], [{ vasija_id: 'p1', litros: 60 }], V);
  const b = armarEscena([{ vasija_id: 'b1', lote: 'L', litros: 50 }], [{ vasija_id: 'p1', litros: 50 }], V);
  assert.notEqual(a.firma, b.firma);
});

test('corte planificado: lotes sin nivel, destino con nivel y %', () => {
  const vs = new Map([['p1', { codigo: 'P-12', tipo: 'pileta', capacidad: 1000, litros: 0, lote: null }]]);
  const e = armarEscenaCorte([{ codigo: 'L26-0001', litrosLote: 900, litros: 600 }, { codigo: 'L26-0002', litrosLote: 400, litros: 400 }], [{ vasija_id: 'p1', litros: 1000 }], vs);
  assert.equal(e.estado, 'ok');
  assert.deepEqual(e.aportes.map((a) => a.pct), [60, 40]);
  assert.equal(e.origenes[0].pctDespues, null);
  assert.deepEqual([e.origenes[0].despues, e.destinos[0].pctDespues], [300, 100]);
});

test('corte planificado: destino con vino de un componente no se dibuja', () => {
  const vs = new Map([['t1', { codigo: 'T-01', tipo: 'tanque', capacidad: 2000, litros: 900, lote: 'L26-0001' }]]);
  const e = armarEscenaCorte([{ codigo: 'L26-0001', litrosLote: 900, litros: 600 }, { codigo: 'L26-0002', litrosLote: 400, litros: 400 }], [{ vasija_id: 't1', litros: 1000 }], vs);
  assert.equal(e.estado, 'ok');
  assert.equal(e.destinos[0].pctDespues, null);
  assert.ok(e.nota);
});

test('corte planificado: lote sin vino suficiente y litros que no cuadran', () => {
  const vs = new Map([['p1', { codigo: 'P-12', tipo: 'pileta', capacidad: 1000, litros: 0, lote: null }]]);
  assert.equal(armarEscenaCorte([{ codigo: 'A', litrosLote: 100, litros: 600 }, { codigo: 'B', litrosLote: 400, litros: 400 }], [{ vasija_id: 'p1', litros: 1000 }], vs).estado, 'invalida');
  assert.equal(armarEscenaCorte([{ codigo: 'A', litrosLote: 900, litros: 600 }], [{ vasija_id: 'p1', litros: 500 }], vs).estado, 'invalida');
});
