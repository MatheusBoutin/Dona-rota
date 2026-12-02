import test from 'node:test';
import assert from 'node:assert/strict';
import Trip from '../src/models/Trip.js';
import sequelize from '../src/config/database.js';
import { tripService } from '../src/services/tripService.js';

test('criação, listagem, consulta, edição parcial e exclusão usam o modelo', async () => {
  const originals = { create: Trip.create, findAll: Trip.findAll, findByPk: Trip.findByPk, transaction: sequelize.transaction, query: sequelize.query };
  const calls = [];
  const record = { update: async (data) => { calls.push(['update', data]); return { id: 1, ...data }; }, destroy: async () => { calls.push(['destroy']); } };
  try {
    sequelize.transaction = async fn => fn({ LOCK: { UPDATE: 'UPDATE' } });
    sequelize.query = async () => [[]];
    Trip.create = async (data) => { calls.push(['create', data]); return { id: 1, ...data }; };
    Trip.findAll = async (options) => { calls.push(['list', options]); return [record]; };
    Trip.findByPk = async (id) => { calls.push(['find', id]); return id === '1' ? record : null; };
    await tripService.create({ destination: 'Aparecida' });
    await tripService.list();
    await tripService.get('1');
    await tripService.update('1', { destination: null });
    await tripService.remove('1');
    assert.deepEqual(calls[0], ['create', { destination: 'Aparecida' }]);
    assert.deepEqual(calls[4], ['update', { destination: null }]);
    assert.deepEqual(calls.at(-1), ['destroy']);
    await assert.rejects(tripService.get('2'), { status: 404, code: 'TRIP_NOT_FOUND' });
    await assert.rejects(tripService.remove('invalid'), { status: 400, code: 'INVALID_ID' });
  } finally { Trip.create = originals.create; Trip.findAll = originals.findAll; Trip.findByPk = originals.findByPk; sequelize.transaction = originals.transaction; sequelize.query = originals.query; }
});
