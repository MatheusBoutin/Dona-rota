import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import sequelize from '../src/config/database.js';
import { expenseService } from '../src/services/expenseService.js';
import { financeService } from '../src/services/financeService.js';
import { layoutService } from '../src/services/layoutService.js';
import { lodgingService } from '../src/services/lodgingService.js';
import { passengerService } from '../src/services/passengerService.js';
import { receiptService } from '../src/services/receiptService.js';
import { tripService } from '../src/services/tripService.js';
import { getTripSummary } from '../src/services/tripSummary.js';

test('encerramento preserva o resumo e os recibos e bloqueia escritas no PostgreSQL', {
  skip: process.env.RUN_DB_INTEGRATION !== '1',
}, async () => {
  const { id } = await tripService.create({
    destination: 'Serra', seatCapacity: 40, fundraisingGoal: '1000', defaultBusAmount: '100',
  });
  const passenger = await passengerService.create(id, 1, { name: 'Ana' });
  const pay = amount => financeService.register(id, passenger.id, {
    amount, method: 'PIX', paidOn: '2026-12-04', idempotencyKey: randomUUID(),
  }, 'bus');
  try {
    const { payments: [payment] } = await pay('40.50');
    const { payments } = await pay('10.00');
    const canceled = payments.find(entry => entry.id !== payment.id);
    await financeService.cancel(id, passenger.id, canceled.id, 'bus');
    const receipt = await receiptService.issue(id, passenger.id, { paymentId: payment.id });
    await expenseService.save(id, null, { description: 'Hotel', category: 'hotel', amount: '25.00', idempotencyKey: randomUUID() });

    const { trip, ...summary } = await getTripSummary(id);
    assert.equal(trip.closedAt, null);
    assert.deepEqual(summary, {
      occupiedSeats: 1, totalCollected: '40.50', balance: '59.50',
      awaitingRoom: 1, pendingPayments: 1, pendingExpenses: '25.00',
    });
    await assert.rejects(tripService.setClosure(id, { closed: true }), { status: 400 });
    const closed = await tripService.setClosure(id, { closed: true, confirmed: true });
    assert.ok(closed.closedAt instanceof Date);
    assert.equal((await tripService.setClosure(id, { closed: true, confirmed: true })).closedAt.getTime(), closed.closedAt.getTime());
    const { trip: closedTrip, ...closedSummary } = await getTripSummary(id);
    assert.deepEqual(closedSummary, summary);
    assert.equal(closedTrip.closedAt.getTime(), closed.closedAt.getTime());

    for (const mutate of [
      () => tripService.update(id, { destination: 'Outro destino' }),
      () => tripService.remove(id),
      () => passengerService.update(id, passenger.id, { name: 'Outro nome' }),
      () => pay('1.00'),
      () => layoutService.saveTemplate(id, 'Modelo'),
      () => receiptService.issue(id, passenger.id, { scope: 'complete' }),
    ]) await assert.rejects(mutate(), { code: 'TRIP_CLOSED' });
    for (const sql of [
      'UPDATE "Passengers" SET "seatNumber" = 2 WHERE "tripId" = :id',
      'INSERT INTO "SeatStates" ("tripId", "seatNumber", status, "updatedAt") VALUES (:id, 2, \'blocked\', NOW())',
      'UPDATE "Expenses" SET amount = 30 WHERE "tripId" = :id',
      'UPDATE "People" SET name = \'Outro nome\' WHERE id IN (SELECT "personId" FROM "Passengers" WHERE "tripId" = :id)',
    ]) await assert.rejects(sequelize.query(sql, { replacements: { id } }), error => error.parent?.constraint === 'trip_closed');

    assert.equal((await layoutService.get(id)).items.length, 40);
    assert.equal((await lodgingService.get(id)).passengers.length, 1);
    assert.equal((await receiptService.issue(id, passenger.id, { paymentId: payment.id })).id, receipt.id);
    assert.equal((await receiptService.get(id, passenger.id, receipt.id)).id, receipt.id);
    assert.equal((await tripService.setClosure(id, { closed: false, confirmed: true })).closedAt, null);
    assert.equal((await tripService.update(id, { destination: 'Reaberta' })).destination, 'Reaberta');
  } finally {
    await tripService.setClosure(id, { closed: false, confirmed: true });
    await sequelize.query('DELETE FROM "PaymentReceipts" WHERE "passengerId" = :passenger; DELETE FROM "Payments" WHERE "passengerId" = :passenger; DELETE FROM "Expenses" WHERE "tripId" = :id; DELETE FROM "Trips" WHERE id = :id', {
      replacements: { passenger: passenger.id, id },
    });
    await sequelize.close();
  }
});
