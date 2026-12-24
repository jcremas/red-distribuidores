// Casos sintéticos de presentación (no son datos de la bodega).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agruparMapa, type VasijaMapaFila } from '../mapa-vasijas.ts';

const fila = (p: Partial<VasijaMapaFila>): VasijaMapaFila => ({
  id: 'x', codigo: 'X', tipo: 'tanque', grupo: null, capacidad_l: 1000, litros: 0, ocupacion_pct: 0, estado: 'operativa',
  lotes: 0, lote_codigo: null, lote_color: null, establecimiento_id: 'e1', establecimiento: 'Est 1', sector_id: 's1', sector: 'Nave 1', ...p,
});

test('dos naves con el mismo nombre en distintos establecimientos no se mezclan', () => {
  const m = agruparMapa([
    fila({ id: 'a', sector_id: 's1', sector: 'Nave 1', establecimiento_id: 'e1' }),
    fila({ id: 'b', sector_id: 's2', sector: 'Nave 1', establecimiento_id: 'e2', establecimiento: 'Est 2' }),
  ]);
  assert.equal(m.length, 2);
  assert.deepEqual(m.map((e) => e.naves.map((n) => n.fichas.map((f) => f.id))), [[['a']], [['b']]]);
});

test('libres: vacías operativas con dato; una sin dato no cuenta como libre', () => {
  const [e] = agruparMapa([
    fila({ id: 'a' }), fila({ id: 'b', litros: 500, ocupacion_pct: 50, lote_codigo: 'L1' }),
    fila({ id: 'c', estado: 'en_reparacion' }), fila({ id: 'd', ocupacion_pct: null }),
  ]);
  assert.equal(e.naves[0].libres, 1);
  assert.equal(e.litros, 500);
});

test('las barricas de un grupo forman una ficha con la suma; sin grupo, una ficha por barrica', () => {
  const b = (id: string, grupo: string | null, litros: number, lote: string | null, color: string | null) =>
    fila({ id, tipo: 'barrica', grupo, capacidad_l: 225, litros, ocupacion_pct: (litros * 100) / 225, lote_codigo: lote, lote_color: color, lotes: lote ? 1 : 0 });
  const [e] = agruparMapa([b('1', 'BA', 225, 'L1', 'tinto'), b('2', 'BA', 200, 'L1', 'tinto'), b('3', null, 0, null, null), b('4', 'BB', 225, 'L2', 'tinto'), b('5', 'BB', 225, 'L3', 'blanco')]);
  const f = e.naves[0].fichas;
  assert.deepEqual(f.map((x) => x.codigo), ['BA', 'X', 'BB']);
  assert.equal(f[0].litros, 425);
  assert.equal(f[0].capacidad_l, 450);
  assert.equal(f[0].ocupacion_pct, 94.4);
  assert.equal(f[0].lote_codigo, 'L1');
  assert.equal(f[0].lote_color, 'tinto');
  assert.equal(f[0].href, '/bodega/barricas?g=BA');
  assert.equal(f[2].lotes, 2);
  assert.equal(f[2].lote_color, null);
  assert.equal(e.naves[0].vasijas, 5);
});

test('grupo con una barrica sin dato: el grupo queda sin dato (no se toma como vacío)', () => {
  const [e] = agruparMapa([fila({ id: '1', tipo: 'barrica', grupo: 'BA', litros: 0, ocupacion_pct: null })]);
  assert.equal(e.naves[0].fichas[0].ocupacion_pct, null);
});
