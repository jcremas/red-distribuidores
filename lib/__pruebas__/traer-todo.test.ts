import { test } from 'node:test';
import assert from 'node:assert/strict';
import { traerTodo, traerPrimeros, DemasiadasFilas } from '../traer-todo.ts';

// Imita la API de Supabase: devuelve como máximo 1000 filas por pedido, según el rango.
const fuente = (n: number, error?: string) => {
  const pedidos: [number, number][] = [];
  const armar = () => ({
    range: async (d: number, h: number) => {
      pedidos.push([d, h]);
      if (error) return { data: null, error: { message: error } };
      const filas = Array.from({ length: Math.max(0, Math.min(n, h + 1) - d) }, (_, i) => d + i);
      return { data: filas.slice(0, 1000), error: null };
    },
  });
  return { armar, pedidos };
};

test('trae todo en tandas de 1000 sin repetir ni saltear', async () => {
  const { armar, pedidos } = fuente(2500);
  const filas = await traerTodo(armar);
  assert.equal(filas.length, 2500);
  assert.deepEqual(filas.slice(998, 1002), [998, 999, 1000, 1001]);
  assert.deepEqual(pedidos, [[0, 999], [1000, 1999], [2000, 2999]]);
});

test('con justo 1000 hace un pedido más para confirmar que no hay más', async () => {
  const { armar, pedidos } = fuente(1000);
  assert.equal((await traerTodo(armar)).length, 1000);
  assert.equal(pedidos.length, 2);
});

test('vacío devuelve vacío', async () => {
  assert.deepEqual(await traerTodo(fuente(0).armar), []);
});

test('un error de la base se informa, no se devuelve un total parcial', async () => {
  await assert.rejects(traerTodo(fuente(10, 'sin permiso').armar), /sin permiso/);
});

test('más del tope pide acotar con filtros', async () => {
  await assert.rejects(traerTodo(fuente(5000).armar, 3000), DemasiadasFilas);
});

test('traerPrimeros trae solo las primeras n, en tandas', async () => {
  const { armar, pedidos } = fuente(5000);
  const filas = await traerPrimeros(armar, 1500);
  assert.equal(filas.length, 1500);
  assert.deepEqual(pedidos, [[0, 999], [1000, 1499]]);
});

test('traerPrimeros para cuando la consulta tiene menos', async () => {
  const { armar, pedidos } = fuente(120);
  assert.equal((await traerPrimeros(armar, 1000)).length, 120);
  assert.equal(pedidos.length, 1);
});
