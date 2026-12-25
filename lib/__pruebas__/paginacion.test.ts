import { test } from 'node:test';
import assert from 'node:assert/strict';
import { numeroPagina, rangoPagina, totalPaginas, paginaDeUnion } from '../paginacion.ts';

test('número de página: solo enteros desde 1', () => {
  assert.equal(numeroPagina(undefined), 1);
  assert.equal(numeroPagina('3'), 3);
  for (const v of ['0', '-2', '1.5', 'abc', '', '9999999']) assert.equal(numeroPagina(v), 1);
});

test('rango y total de páginas', () => {
  assert.deepEqual(rangoPagina(1, 50), [0, 49]);
  assert.deepEqual(rangoPagina(3, 50), [100, 149]);
  assert.equal(totalPaginas(0, 50), 1);
  assert.equal(totalPaginas(50, 50), 1);
  assert.equal(totalPaginas(51, 50), 2);
});

test('página de dos listas ordenadas: igual que ordenar todo y cortar', () => {
  const a = [100, 97, 90, 85, 60, 40, 20, 5];
  const b = [99, 98, 70, 65, 64, 10, 3];
  const cmp = (x: number, y: number) => y - x;
  const todo = [...a, ...b].sort(cmp);
  for (const pagina of [1, 2, 3, 4]) {
    const por = 4, n = pagina * por;
    assert.deepEqual(paginaDeUnion(a.slice(0, n), b.slice(0, n), cmp, pagina, por), todo.slice((pagina - 1) * por, n));
  }
});
