import { test } from 'node:test';
import assert from 'node:assert/strict';
import { limpiarBusqueda, orIlike } from '../busqueda.ts';

test('limpiarBusqueda saca lo que puede romper el filtro', () => {
  assert.equal(limpiarBusqueda('a,b),estado.eq.x'), 'a b  estado.eq.x');
  assert.equal(limpiarBusqueda('  Malbec 2025  '), 'Malbec 2025');
  assert.equal(limpiarBusqueda(null), '');
  assert.equal(limpiarBusqueda('x'.repeat(80)).length, 60);
});

test('orIlike arma una condición por columna', () => {
  assert.equal(orIlike(['codigo', 'nombre'], 'L25'), 'codigo.ilike.%L25%,nombre.ilike.%L25%');
});
