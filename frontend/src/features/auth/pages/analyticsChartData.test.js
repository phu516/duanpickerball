import test from 'node:test';
import assert from 'node:assert/strict';
import { chartScale } from './analyticsChartData.js';

test('count axes start at zero, contain the largest count and use integer ticks', () => {
  for (const values of [[0, 0], [0, 1], [6, 4, 7, 0], [200, 901], [1_200_000, 40]]) {
    const { top, ticks } = chartScale(values);
    assert.equal(ticks[0], 0);
    assert.ok(top >= Math.max(...values));
    assert.ok(ticks.every(Number.isInteger));
    assert.equal(ticks.at(-1), top);
    assert.ok(ticks.length <= 6);
  }
});

test('average axes preserve fractions instead of rounding low averages to zero', () => {
  const { top, ticks } = chartScale([0, 0.12, 0.36], true);
  assert.ok(top >= 0.36 && top < 1);
  assert.ok(ticks.some(tick => tick > 0 && tick < 1));
});

test('empty and zero-only reports always have a usable positive scale', () => {
  for (const values of [[], [0], [0, 0, 0]]) {
    const scale = chartScale(values);
    assert.ok(Number.isFinite(scale.top) && scale.top > 0);
    assert.equal(0 / scale.top, 0);
  }
});
