// Testes do eixo Y adaptativo dos gráficos de linha (Gabriel, 29/12).
// Rodar: npm run test:meta (inclui este arquivo)
import assert from 'node:assert/strict';
import test from 'node:test';
import { niceAxis, niceAxisRange } from './chartTicks.ts';

test('máximo 200 gera os níveis do exemplo: 0, 50, 100, 150, 200', () => {
  assert.deepEqual(niceAxis(200), { max: 200, ticks: [0, 50, 100, 150, 200] });
  assert.deepEqual(niceAxis(199).ticks, [0, 50, 100, 150, 200]);
});

test('máximo baixo continua legível, sem nível fracionário esquisito', () => {
  assert.deepEqual(niceAxis(7).ticks, [0, 2, 4, 6, 8]);
  assert.deepEqual(niceAxis(3).ticks, [0, 1, 2, 3]);
  assert.deepEqual(niceAxis(43).ticks, [0, 20, 40, 60]);
  assert.deepEqual(niceAxis(0), { max: 1, ticks: [0, 1] });
});

test('montante alto do nada: topo cobre o máximo, poucos níveis bonitos', () => {
  const axis = niceAxis(123456);
  assert.ok(axis.max >= 123456, `topo ${axis.max} cobre 123456`);
  assert.deepEqual(axis.ticks, [0, 50000, 100000, 150000]);
  const milhoes = niceAxis(4800000);
  assert.ok(milhoes.max >= 4800000);
  assert.ok(milhoes.ticks.length >= 3 && milhoes.ticks.length <= 7);
  assert.equal(milhoes.ticks[0], 0);
});

test('qualquer máximo: ticks crescentes, únicos e topo >= máximo', () => {
  for (const max of [1, 9, 17, 88, 310, 999, 1642, 2161, 54321, 999999]) {
    const axis = niceAxis(max);
    assert.ok(axis.max >= max, `${max}: topo ${axis.max}`);
    assert.equal(axis.ticks[0], 0);
    assert.equal(axis.ticks[axis.ticks.length - 1], axis.max);
    for (let i = 1; i < axis.ticks.length; i += 1) {
      assert.ok(axis.ticks[i] > axis.ticks[i - 1], `${max}: ordem`);
    }
  }
});

test('faixa ancorada (seguidores): níveis reais, sem repetir rótulo', () => {
  const axis = niceAxisRange(2161, 2165);
  assert.ok(axis.min <= 2161 && axis.max >= 2165);
  assert.equal(new Set(axis.ticks).size, axis.ticks.length);
  const larga = niceAxisRange(1800, 2600);
  assert.ok(larga.min <= 1800 && larga.max >= 2600);
  assert.deepEqual(larga.ticks, [1800, 2000, 2200, 2400, 2600]);
});
