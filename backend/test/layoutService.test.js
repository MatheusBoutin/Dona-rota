import test from 'node:test';
import assert from 'node:assert/strict';
import { generateLayout, validateLayout, singleBusLayout, doubleDecker64 } from '../src/services/layoutService.js';

test('reúne o croqui antigo em um mapa sem renumerar poltronas', () => {
  const original = doubleDecker64();
  original.items.find(item => item.number === 49).number = 75;
  const layout = singleBusLayout(original);
  assert.equal(original.floors, 2);
  assert.equal(layout.floors, 1);
  assert.deepEqual(layout.items.map(item => item.number), [...Array.from({ length: 64 }, (_, i) => i + 1).filter(number => number !== 49), 75]);
  assert.deepEqual(validateLayout(layout, 64), layout);
});

test('gera um mapa contínuo, inclusive com a última fileira incompleta', () => {
  for (const capacity of [40, 41, 64, 68]) {
    const layout = generateLayout(capacity);
    assert.equal(layout.floors, 1);
    assert.deepEqual(layout.items.map(item => item.number), Array.from({ length: capacity }, (_, i) => i + 1));
    assert.equal(layout.items.at(-1).y, Math.floor((capacity - 1) / 4));
    assert.deepEqual(validateLayout(layout, capacity), layout);
  }
});

test('rejeita capacidade, posição e numeração inválidas', () => {
  assert.throws(() => generateLayout(39), { code: 'INVALID_LAYOUT' });
  assert.throws(() => generateLayout(69), { code: 'INVALID_LAYOUT' });
  assert.equal(validateLayout(generateLayout(68), 68).items.filter(item => item.type === 'seat').length, 68);
  const withBed = generateLayout(40);
  withBed.items.push({ type: 'driverBed', floor: 0, x: 2, y: 0 });
  assert.deepEqual(validateLayout(withBed, 40), withBed);
  const layout = generateLayout(40);
  layout.items.find(item => item.type === 'seat').number = 2;
  assert.throws(() => validateLayout(layout, 40), { code: 'INVALID_LAYOUT' });
});
