import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sumar, fijar, leer, disponibles, botellas, total, paraEnviar, enCajas, aCajaCompleta, ajustarACajas } from '../carrito.ts';

test('sumar agrega y acumula', () => {
  let c = sumar([], 'a', 6);
  c = sumar(c, 'a', 6);
  c = sumar(c, 'b', 1);
  assert.deepEqual(c, [{ producto_id: 'a', unidades: 12 }, { producto_id: 'b', unidades: 1 }]);
  assert.equal(botellas(c), 13);
});

test('fijar en 0 quita; negativos y decimales se limpian', () => {
  const c = fijar(fijar([{ producto_id: 'a', unidades: 3 }], 'a', 0), 'b', 2.7);
  assert.deepEqual(c, [{ producto_id: 'b', unidades: 2 }]);
  assert.deepEqual(fijar(c, 'b', -5), []);
});

test('leer descarta basura y duplicados', () => {
  assert.deepEqual(leer('no json'), []);
  assert.deepEqual(leer('{"a":1}'), []);
  assert.deepEqual(leer('[{"producto_id":"a","unidades":2},{"producto_id":"a","unidades":5},{"producto_id":3},{"producto_id":"b","unidades":0}]'), [{ producto_id: 'a', unidades: 2 }]);
});

test('disponibles quita lo que ya no está en la lista', () => {
  assert.deepEqual(disponibles([{ producto_id: 'a', unidades: 1 }, { producto_id: 'x', unidades: 1 }], new Set(['a'])), [{ producto_id: 'a', unidades: 1 }]);
});

test('total de referencia: null si falta un precio', () => {
  const c = [{ producto_id: 'a', unidades: 6 }, { producto_id: 'b', unidades: 2 }];
  assert.equal(total(c, (id) => (id === 'a' ? 100 : 50)), 700);
  assert.equal(total(c, (id) => (id === 'a' ? 100 : null)), null);
});

test('paraEnviar manda botellas, sin precios', () => {
  assert.equal(paraEnviar([{ producto_id: 'a', unidades: 6 }]), '[{"producto_id":"a","cantidad":6}]');
});

test('enCajas', () => {
  assert.equal(enCajas(12, 6), '2 cajas (12 botellas)');
  assert.equal(enCajas(7, 6), '1 caja + 1 botella');
  assert.equal(enCajas(3, 6), '3 botellas');
  assert.equal(enCajas(1, 1), '1 botella');
});

test('por caja cerrada: redondea a la caja completa de arriba', () => {
  assert.equal(aCajaCompleta(1, 6), 6);
  assert.equal(aCajaCompleta(7, 6), 12);
  assert.equal(aCajaCompleta(8, 4), 8);
  assert.equal(aCajaCompleta(0, 6), 0);
  assert.equal(aCajaCompleta(5, 1), 5);
  assert.equal(aCajaCompleta(99999, 6) % 6, 0);
  assert.deepEqual(ajustarACajas([{ producto_id: 'a', unidades: 3 }, { producto_id: 'b', unidades: 5 }], (id) => (id === 'a' ? 6 : 4)),
    [{ producto_id: 'a', unidades: 6 }, { producto_id: 'b', unidades: 8 }]);
  assert.equal(enCajas(12, 6), '2 cajas (12 botellas)');
});
