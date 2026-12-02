import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePassenger } from '../src/services/passengerService.js';
const valid = { name: 'Ana', phone: '11999999999', emergencyName: 'Maria', emergencyPhone: '11888888888' };
test('somente nome é obrigatório; campos informados são validados', () => {
  assert.deepEqual(validatePassenger(valid), valid);
  assert.equal(validatePassenger({ ...valid, name: ' Ana ' }).name, 'Ana');
  assert.deepEqual(validatePassenger({ name: 'Ana' }), { name: 'Ana', phone: null, emergencyName: null, emergencyPhone: null });
  for (const change of [{ phone: 'abc' }, { name: '' }, { amountDue: '-1' }, { unexpected: 'x' }]) {
    assert.throws(() => validatePassenger({ ...valid, ...change }), { code: 'VALIDATION_ERROR' });
  }
});
