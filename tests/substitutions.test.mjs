import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateBlend } from '../client/substitutions.js';

const USES = ['roti', 'baking', 'coating', 'sooji'];
const AMOUNTS = [100, 137, 250, 999, 5000];

for (const use of USES) {
  test(use + ' blend sums to the requested weight at every supported amount', () => {
    for (const amount of AMOUNTS) {
      const result = calculateBlend(use, amount);
      const sum = result.ingredients.reduce((total, part) => total + part.grams, 0);
      assert.equal(result.total, amount);
      assert.equal(sum, amount);
      assert.ok(result.ingredients.every((part) => part.grams >= 0));
      assert.equal(result.ingredients.reduce((total, part) => total + part.percent, 0), 100);
    }
  });
}

test('roti blend includes the binder and expected dry blend proportions', () => {
  const result = calculateBlend('roti', 100);
  assert.deepEqual(result.ingredients.map((part) => [part.id, part.grams]), [
    ['rice', 40],
    ['jowar', 25],
    ['tapioca', 20],
    ['potato', 10],
    ['psyllium', 5]
  ]);
});

test('sooji option uses coarse rice rava as a texture substitute', () => {
  const result = calculateBlend('sooji', 250);
  assert.deepEqual(result.ingredients, [{ id: 'riceRava', percent: 100, grams: 250 }]);
});

test('invalid use and out-of-range amounts are rejected', () => {
  assert.throws(() => calculateBlend('unknown', 250), RangeError);
  for (const amount of [0, 99, 5001, NaN, Infinity, '']) {
    assert.throws(() => calculateBlend('roti', amount), RangeError);
  }
});

test('decimal quantities are rounded and the total remains exact', () => {
  const result = calculateBlend('baking', 250.6);
  assert.equal(result.total, 251);
  assert.equal(result.ingredients.reduce((total, part) => total + part.grams, 0), 251);
});
