import test from 'node:test';
import assert from 'node:assert/strict';
import Trip from '../src/models/Trip.js';
import { tripService, validateTrip } from '../src/services/tripService.js';

test('aceita cadastro vazio e campos opcionais', () => {
  assert.deepEqual(validateTrip({}), {});
  assert.deepEqual(validateTrip({ destination: null, travelDate: null, seatCapacity: null, fundraisingGoal: null }), { destination: null, travelDate: null, seatCapacity: null, fundraisingGoal: null });
});
test('normaliza cadastro completo', () => {
  assert.deepEqual(validateTrip({ destination: '  Aparecida  ', travelDate: '2025-01-01', seatCapacity: 40, fundraisingGoal: '1200.5' }), { destination: 'Aparecida', travelDate: '2025-01-01', seatCapacity: 40, fundraisingGoal: '1200.50' });
});
test('rejeita dados inválidos', () => {
  for (const data of [{ destination: '   ' }, { travelDate: '2025-02-30' }, { seatCapacity: 0 }, { seatCapacity: 1.5 }, { fundraisingGoal: '-1' }, { fundraisingGoal: '1.234' }, { unknown: true }]) {
    assert.throws(() => validateTrip(data), { status: 400, code: 'VALIDATION_ERROR' });
  }
});
test('atualização parcial preserva semântica de omissão e null', () => {
  assert.deepEqual(validateTrip({ destination: null }), { destination: null });
  assert.deepEqual(validateTrip({ seatCapacity: 40 }), { seatCapacity: 40 });
});
test('criação distribui automaticamente as poltronas por piso', async () => {
  const create = Trip.create;
  try {
    Trip.create = async data => data;
    assert.deepEqual(await tripService.create({ seatCapacity: 41, busType: 'double' }), { seatCapacity: 41, busType: 'double', lowerDeckSeats: 21, upperDeckSeats: 20 });
  } finally { Trip.create = create; }
});
