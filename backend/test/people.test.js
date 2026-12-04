import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomInt, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import app from '../app.js';
import sequelize from '../src/config/database.js';
import { financeService } from '../src/services/financeService.js';
import { lodgingService } from '../src/services/lodgingService.js';
import { passengerService } from '../src/services/passengerService.js';
import { personService } from '../src/services/personService.js';
import { tripService } from '../src/services/tripService.js';
import { loadReport } from '../src/reports/reportData.js';

test('reutiliza cadastro pessoal, bloqueia CPF repetido e mantém dados por viagem', { skip: process.env.RUN_DB_INTEGRATION !== '1' }, async () => {
  const oldTrip = await tripService.create({ destination: 'Serra', seatCapacity: 40, defaultBusAmount: '150.00' });
  const nextTrip = await tripService.create({ destination: 'Praia', seatCapacity: 40, defaultBusAmount: '90.00', defaultHotelAmount: '35.00' });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const cpf = '0' + String(randomInt(10 ** 9, 10 ** 10));
    const identity = { name: 'Lívia Duarte', phone: '(11) 99999-0000', cpf: cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4'), rg: '00001' };
    const first = await passengerService.create(oldTrip.id, 1, identity);
    await financeService.register(oldTrip.id, first.id, {
      amount: '50.00', method: 'PIX', paidOn: '2026-12-01', idempotencyKey: randomUUID(),
    }, 'bus');
    await lodgingService.updatePreferences(oldTrip.id, first.id, { lodgingNotes: 'Cama baixa' });
    await assert.rejects(passengerService.create(nextTrip.id, 0, { personId: first.personId }), { code: 'INVALID_SEAT' });
    await assert.rejects(passengerService.create(nextTrip.id, 2, { ...identity, cpf }), { code: 'CPF_EXISTS' });
    const linked = await passengerService.create(nextTrip.id, 2, { personId: first.personId });
    assert.notEqual(linked.id, first.id);
    await assert.rejects(passengerService.create(nextTrip.id, 3, { personId: first.personId }), { code: 'PERSON_ALREADY_IN_TRIP' });
    await assert.rejects(passengerService.create(nextTrip.id, 3, { name: 'Livia Duarte', phone: '11999990000' }), { code: 'PERSON_ALREADY_IN_TRIP' });
    const current = await financeService.overview(nextTrip.id, linked.id);
    assert.equal(current.bus.agreedAmount, '90.00');
    assert.equal(current.hotel.agreedAmount, '35.00');
    assert.equal(current.summary.totalPaid, '0.00');
    assert.deepEqual(current.bus.payments, []);
    assert.equal((await lodgingService.get(nextTrip.id)).passengers[0].lodgingNotes, null);
    assert.equal((await lodgingService.get(oldTrip.id)).passengers[0].lodgingNotes, 'Cama baixa');
    assert.equal((await passengerService.documents(nextTrip.id, linked.id)).rg, '00001');
    assert.ok((await personService.suggestions({ name: 'Livia Duarte', phone: '11999990000' })).some(person => person.id === first.personId));
    const base = 'http://127.0.0.1:' + server.address().port + '/api/people';
    const list = await fetch(base + '?q=Livia');
    assert.equal(list.status, 200);
    assert.equal(list.headers.get('cache-control'), 'no-store');
    assert.deepEqual((await list.json()).find(person => person.id === first.personId), { id: first.personId, name: identity.name, phone: identity.phone });
    const response = await fetch(base + '/' + first.personId, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...identity, name: 'Lívia Martins', rg: '00002' }),
    });
    assert.equal(response.status, 200);
    const person = await response.json();
    assert.deepEqual(person.history.map(trip => trip.seatNumber), [2, 1]);
    assert.equal((await passengerService.list(oldTrip.id))[0].name, 'Lívia Martins');
    assert.equal((await loadReport(String(nextTrip.id), 'documents', 'seat')).sections[0].rows[0][3], '00002');
    await passengerService.remove(nextTrip.id, linked.id);
    assert.equal((await personService.get(first.personId)).history[0].removed, true);
    const restored = await passengerService.create(nextTrip.id, 3, { personId: first.personId });
    assert.equal(restored.id, linked.id);
    assert.equal((await personService.get(first.personId)).history.length, 2);
    assert.equal((await financeService.get(oldTrip.id, first.id, 'bus')).totalPaid, '50.00');
  } finally {
    await new Promise(resolve => server.close(resolve));
    await sequelize.close();
  }
});
