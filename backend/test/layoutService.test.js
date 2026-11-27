import test from 'node:test';
import assert from 'node:assert/strict';
import { generateLayout, validateLayout, doubleDecker64 } from '../src/services/layoutService.js';

test('croqui Double Decker tem 48 poltronas em cima e 16 embaixo', () => {
  const layout = doubleDecker64();
  assert.equal(layout.items.filter(item => item.type === 'seat' && item.floor === 1).length, 48);
  assert.equal(layout.items.filter(item => item.type === 'seat' && item.floor === 0).length, 16);
  assert.deepEqual(layout.items.filter(item => item.type === 'seat' && item.floor === 0).map(item => item.number), Array.from({ length: 16 }, (_, i) => i + 49));
  assert.deepEqual(validateLayout(layout, 64), layout);
});

test('gera layout real para capacidade mínima e dois pisos', () => {
  const layout = generateLayout(40, 2);
  assert.equal(layout.floors, 2);
  assert.equal(layout.items.filter(item => item.type === 'seat').length, 40);
  assert.ok(layout.items.every(item => item.type === 'seat'));
  assert.equal(layout.items.filter(item => item.floor === 0).length, 20);
  assert.deepEqual(validateLayout(layout, 40), layout);
});

test('rejeita capacidade, posição e numeração inválidas', () => {
  assert.throws(() => generateLayout(39), { code: 'INVALID_LAYOUT' });
  assert.throws(() => generateLayout(69), { code: 'INVALID_LAYOUT' });
  assert.equal(validateLayout(generateLayout(68, 2), 68).items.filter(item => item.type === 'seat').length, 68);
  const withBed = generateLayout(40, 2);
  withBed.items.push({ type: 'driverBed', floor: 0, x: 2, y: 0 });
  assert.deepEqual(validateLayout(withBed, 40), withBed);
  const layout = generateLayout(40);
  layout.items.find(item => item.type === 'seat').number = 2;
  assert.throws(() => validateLayout(layout, 40), { code: 'INVALID_LAYOUT' });
});
