import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import sequelize from '../src/config/database.js';
import { passengerService } from '../src/services/passengerService.js';
import { generateLayout } from '../src/services/layoutService.js';

test('PostgreSQL persiste alocação, troca, bloqueio e desfazer em 40 e 68 lugares', { skip: process.env.RUN_DB_INTEGRATION !== '1' }, async () => {
  for (const [capacity, floors] of [[40, 1], [68, 2]]) {
    const [rows] = await sequelize.query('INSERT INTO "Trips" (destination, "seatCapacity", "busType", "defaultPassengerAmount", "createdAt", "updatedAt") VALUES (:name, :capacity, :type, 125.50, NOW(), NOW()) RETURNING id', { replacements: { name: 'Teste de passageiros', capacity, type: floors === 2 ? 'double' : 'single' } });
    const tripId = rows[0].id;
    try {
      await sequelize.query('INSERT INTO "TripBusLayouts" ("tripId", layout, "createdAt", "updatedAt") VALUES (:tripId, CAST(:layout AS jsonb), NOW(), NOW())', { replacements: { tripId, layout: JSON.stringify(generateLayout(capacity, floors)) } });
      const first = await passengerService.create(tripId, 1, { name: 'Ana' });
      const second = await passengerService.create(tripId, capacity, { name: 'Bia' });
      await assert.rejects(passengerService.move(tripId, first.id, null), { code: 'INVALID_SEAT' });
      const exchange = await passengerService.move(tripId, first.id, capacity);
      let persisted = await passengerService.list(tripId);
      assert.equal(persisted.find(p => p.id === first.id).seatNumber, capacity);
      assert.equal(persisted.find(p => p.id === second.id).seatNumber, 1);
      assert.equal(Number(persisted.find(p => p.id === first.id).agreedAmount), 125.5);
      await passengerService.undo(tripId, exchange.moveId);
      persisted = await passengerService.list(tripId);
      assert.equal(persisted.find(p => p.id === first.id).seatNumber, 1);
      assert.equal(persisted.find(p => p.id === second.id).seatNumber, capacity);
      if (capacity === 68) {
        const to42 = await passengerService.move(tripId, first.id, 42, null);
        assert.equal((await passengerService.list(tripId)).find(p => p.id === first.id).seatNumber, 42);
        await assert.rejects(passengerService.move(tripId, first.id, 68, null), { code: 'MOVE_CONFLICT' });
        await assert.rejects(passengerService.undo(tripId, to42.moveId + 1), { code: 'MOVE_CONFLICT' });
        await passengerService.undo(tripId, to42.moveId);
        assert.equal((await passengerService.list(tripId)).find(p => p.id === first.id).seatNumber, 1);
      }
      await passengerService.setState(tripId, 2, 'blocked');
      await assert.rejects(passengerService.move(tripId, first.id, 2), { code: 'SEAT_BLOCKED' });
      await passengerService.move(tripId, first.id, 3);
      assert.equal((await passengerService.list(tripId)).find(p => p.id === first.id).seatNumber, 3);
      assert.equal((await passengerService.states(tripId))[0].status, 'blocked');
    } finally {
      await sequelize.query('DELETE FROM "Trips" WHERE id = :tripId', { replacements: { tripId } });
    }
  }
  await sequelize.close();
});
