import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cartelesRed, minimoCampana, textoCampana, type CampanaRed } from '../cartel-campanas.ts';

const base = { desde: '2026-12-01', hasta: '2026-12-31', todos_distribuidores: true, todos_productos: true, minimo_unidades: 0, compra_unidades: null, bonifica_unidades: null, descuento_pct: null } as const;
const pct: CampanaRed = { ...base, id: 'c1', nombre: 'Navidad', tipo: 'porcentaje', descuento_pct: '10.50' };
const bon: CampanaRed = { ...base, id: 'c2', nombre: 'Once más uno', tipo: 'bonificacion', compra_unidades: 11, bonifica_unidades: 1, todos_productos: false };

test('texto y mínimo como la base', () => {
  assert.equal(textoCampana(pct), '10,5 % off');
  assert.equal(textoCampana(bon), '11 + 1');
  assert.equal(minimoCampana(bon), 12);
  assert.equal(minimoCampana({ ...pct, minimo_unidades: 24 }), 24);
});

test('una campaña da su texto; dos dan «En promoción»', () => {
  const r = cartelesRed([pct, bon], ['a', 'b'], '2026-12-26', new Set(), new Map([['c2', new Set(['a'])]]));
  assert.equal(r.get('a')!.cartel, 'En promoción');
  assert.match(r.get('a')!.nota, /cada 12 botellas, 1 sin cargo desde 12 botellas/);
  assert.equal(r.get('b')!.cartel, '10,5 % off');
});

test('fuera de fecha o de otro distribuidor no aparece', () => {
  const solo: CampanaRed = { ...pct, todos_distribuidores: false };
  assert.equal(cartelesRed([pct], ['a'], '2027-01-01', new Set(), new Map()).size, 0);
  assert.equal(cartelesRed([solo], ['a'], '2026-12-26', new Set(), new Map()).size, 0);
  assert.equal(cartelesRed([solo], ['a'], '2026-12-26', new Set(['c1']), new Map()).size, 1);
});
