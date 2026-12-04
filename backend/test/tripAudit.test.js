import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import sequelize from '../src/config/database.js';
import Trip from '../src/models/Trip.js';
import Person from '../src/models/Person.js';
import Passenger from '../src/models/Passenger.js';
import Payment from '../src/models/Payment.js';
import Room from '../src/models/Room.js';
import { Expense, ExpensePayment } from '../src/models/Expense.js';
import { listTripAudit } from '../src/services/tripAuditService.js';

test('audita alterações por viagem no PostgreSQL e descarta o histórico junto com o rollback', {
  skip: process.env.RUN_DB_INTEGRATION !== '1',
}, async () => {
  const rollback = new Error('rollback de teste');
  let tripId;
  try {
    await assert.rejects(sequelize.transaction(async transaction => {
      const options = { transaction };
      const trip = await Trip.create({ destination: 'Serra', seatCapacity: 40 }, options);
      tripId = trip.id;
      const person = await Person.create({ name: 'Nome reservado', cpf: '00000000000' }, options);
      const passenger = await Passenger.create({
        tripId, personId: person.id, seatNumber: 1, name: 'Nome reservado',
      }, options);
      const query = (sql, replacements = {}) => sequelize.query(sql, {
        ...options, replacements: { tripId, passengerId: passenger.id, ...replacements },
      });
      await person.update({ rg: 'Documento reservado' }, options);
      await passenger.update({ busAmount: '100', hotelRate: 'courtesy', hotelCourtesyNote: 'Nota reservada' }, options);
      const room = await Room.create({ tripId, capacity: 2, notes: 'Hospedagem reservada' }, options);
      await passenger.update({ roomId: room.id }, options);
      await query(`INSERT INTO "SeatStates" ("tripId", "seatNumber", status, "updatedAt") VALUES (:tripId, 5, 'reserved', NOW())`);
      await query(`UPDATE "SeatStates" SET status = 'blocked' WHERE "tripId" = :tripId AND "seatNumber" = 5`);
      await passenger.update({ seatNumber: 2 }, options);
      await query(`INSERT INTO "PassengerMoves" ("tripId", "passengerId", "fromSeat", "toSeat", "createdAt")
        VALUES (:tripId, :passengerId, 1, 2, NOW())`);
      await query('INSERT INTO "TripBusLayouts" ("tripId", layout, "createdAt", "updatedAt") VALUES (:tripId, CAST(:layout AS jsonb), NOW(), NOW())', {
        layout: JSON.stringify({ items: [{ type: 'seat', number: 1, x: 0, y: 0, floor: 0 }] }),
      });
      await query('UPDATE "TripBusLayouts" SET layout = CAST(:layout AS jsonb) WHERE "tripId" = :tripId', {
        layout: JSON.stringify({ items: [{ type: 'seat', number: 1, x: 1, y: 0, floor: 0 }] }),
      });
      const payment = await Payment.create({
        passengerId: passenger.id, amount: '30', method: 'PIX', category: 'bus',
        paidOn: '2026-12-04', notes: 'Pagamento reservado', idempotencyKey: randomUUID(),
      }, options);
      await query(`INSERT INTO "PaymentReceipts" (id, "passengerId", scope, "paymentIds", snapshot)
        VALUES (:receiptId, :passengerId, 'payment', ARRAY[:paymentId]::integer[], '{"name":"Responsável reservado"}')`,
      { receiptId: randomUUID(), paymentId: payment.id });
      await payment.update({ canceledAt: new Date() }, options);
      const expense = await Expense.create({
        tripId, description: 'Despesa reservada', category: 'hotel', amount: '25', idempotencyKey: randomUUID(),
      }, options);
      await ExpensePayment.create({
        expenseId: expense.id, amount: '10', paidOn: '2026-12-04', idempotencyKey: randomUUID(),
      }, options);
      await trip.update({ closedAt: new Date() }, options);

      const [events] = await query('SELECT * FROM "TripAuditEvents" WHERE "tripId" = :tripId ORDER BY "occurredAt" DESC, id DESC');
      assert.equal(events[0].operation, 'closed');
      assert.deepEqual([...new Set(events.map(event => event.category))].sort(),
        ['courtesies', 'expenses', 'lodging', 'passengers', 'payments', 'rates', 'receipts', 'seats', 'trip']);
      assert.deepEqual(events.find(event => event.entity === 'seat' && event.after.status === 'blocked').before, { status: 'reserved' });
      assert.deepEqual(events.find(event => event.entity === 'move').after, { seatNumber: 2 });
      assert.deepEqual(events.find(event => event.entity === 'layout').after.seatPositions, [[1, [1, 0, 0]]]);
      assert.ok(events.some(event => event.operation === 'profileUpdated'));
      assert.ok(events.some(event => event.operation === 'invalidated'));
      assert.ok(events.every(event => event.actorId === null));
      assert.doesNotMatch(JSON.stringify(events), /00000000000|reservado|reservada|idempotencyKey|cpf|snapshot/i);
      await sequelize.query('SAVEPOINT audit_immutable', options);
      await assert.rejects(query('DELETE FROM "TripAuditEvents" WHERE "tripId" = :tripId'), error => error.parent?.code === '55000');
      await sequelize.query('ROLLBACK TO SAVEPOINT audit_immutable', options);
      throw rollback;
    }), error => error === rollback);
    const [[result]] = await sequelize.query('SELECT count(*)::int AS total FROM "TripAuditEvents" WHERE "tripId" = :tripId', { replacements: { tripId } });
    assert.equal(result.total, 0);
    await assert.rejects(listTripAudit(tripId, {}), { code: 'TRIP_NOT_FOUND' });
    await assert.rejects(listTripAudit(tripId, { category: 'invalid' }), { code: 'VALIDATION_ERROR' });
  } finally {
    await sequelize.close();
  }
});
