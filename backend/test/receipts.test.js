import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import app from '../app.js';
import sequelize from '../src/config/database.js';
import Payment from '../src/models/Payment.js';
import { financeService } from '../src/services/financeService.js';
import { passengerService } from '../src/services/passengerService.js';
import { receiptService } from '../src/services/receiptService.js';
import { tripService } from '../src/services/tripService.js';

test('emite, reimprime e invalida recibos com os dados persistidos', { skip: process.env.RUN_DB_INTEGRATION !== '1' }, async () => {
  const { id: trip } = await tripService.create({ destination: 'Serra', travelDate: '2026-12-10', seatCapacity: 40 });
  const { id: passenger } = await passengerService.create(trip, 1, { name: 'Ana Mota', rg: '12345' });
  const issue = selection => receiptService.issue(trip, passenger, selection);
  const read = id => receiptService.get(trip, passenger, id);
  const pay = (amount, category) => financeService.register(trip, passenger, {
    amount, method: 'PIX', paidOn: '2026-12-02', idempotencyKey: randomUUID(),
  }, category);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    await assert.rejects(issue({ scope: 'bus' }), { code: 'NO_RECEIPT_PAYMENTS' });
    await financeService.setTerms(trip, passenger, { agreedAmount: '70.50', complimentary: false }, 'bus');
    await financeService.setTerms(trip, passenger, { agreedAmount: '20.00', complimentary: false }, 'hotel');
    const { payments: [{ id: paymentId }] } = await pay('30.50', 'bus');
    await pay('20.00', 'hotel');
    const [first, duplicate] = await Promise.all([issue({ paymentId, receivedBy: 'Bia' }), issue({ paymentId, receivedBy: 'Bia' })]);
    assert.equal(duplicate.id, first.id);
    assert.equal(first.snapshot.sections[0].balance, '40.00');
    assert.equal(first.snapshot.receivedBy, 'Bia');
    assert.equal(Object.hasOwn(first.snapshot, 'rg'), false);
    const initialComplete = await issue({ scope: 'complete' });
    assert.deepEqual(initialComplete.snapshot.sections.map(section => [section.category, section.balance]), [['bus', '40.00'], ['hotel', '0.00']]);
    assert.equal((await issue({ scope: 'hotel' })).snapshot.sections[0].totalPaid, '20.00');

    await passengerService.update(trip, passenger, { name: 'Ana Silva' });
    await passengerService.move(trip, passenger, 2);
    await pay('40.00', 'bus');
    assert.equal((await issue({ paymentId })).id, first.id);
    assert.deepEqual((await read(first.id)).snapshot, first.snapshot);
    const settled = await issue({ scope: 'complete' });
    assert.notEqual(settled.id, initialComplete.id);
    assert.ok(settled.snapshot.sections.every(section => section.balance === '0.00'));
    assert.equal((await issue({ scope: 'complete' })).id, settled.id);

    const base = `http://127.0.0.1:${server.address().port}/api/trips/${trip}/passengers/${passenger}/receipts`;
    const issued = await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paymentId }) });
    assert.equal((await issued.json()).id, first.id);
    const file = await fetch(base + '/' + settled.id + '.pdf');
    assert.equal(file.status, 200);
    assert.equal(file.headers.get('cache-control'), 'no-store');
    assert.match(file.headers.get('content-disposition'), /^inline/);
    assert.equal(Buffer.from(await file.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');
    const download = await fetch(base + '/' + settled.id + '.pdf?download=1');
    assert.match(download.headers.get('content-disposition'), /^attachment/);
    await download.arrayBuffer();
    await assert.rejects(receiptService.get(trip, passenger + 1, settled.id), { code: 'RECEIPT_NOT_FOUND' });

    await Payment.update({ method: 'Dinheiro' }, { where: { id: paymentId } });
    assert.ok((await read(first.id)).invalidatedAt);
    assert.ok((await read(settled.id)).invalidatedAt);
    const corrected = await issue({ paymentId });
    assert.notEqual(corrected.id, first.id);
    assert.equal(corrected.snapshot.sections[0].payments[0].method, 'Dinheiro');
    await financeService.cancel(trip, passenger, paymentId, 'bus');
    const canceled = await issue({ paymentId });
    assert.equal(canceled.id, corrected.id);
    assert.ok(canceled.invalidatedAt);
    const bus = await issue({ scope: 'bus' });
    await Payment.destroy({ where: { id: bus.snapshot.sections[0].payments[0].id } });
    assert.ok((await read(bus.id)).invalidatedAt);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await sequelize.close();
  }
});
