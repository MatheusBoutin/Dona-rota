import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import ExcelJS from 'exceljs';
import app from '../app.js';
import sequelize from '../src/config/database.js';
import { buildReport, loadReport } from '../src/reports/reportData.js';
import { excelReport, pdfReport } from '../src/reports/reportFiles.js';
import { financeService } from '../src/services/financeService.js';
import { lodgingService as lodging, validateRoom } from '../src/services/lodgingService.js';
import { passengerService } from '../src/services/passengerService.js';
import { tripService } from '../src/services/tripService.js';

test('valida capacidade personalizada e campos opcionais do quarto', () => {
  assert.deepEqual(validateRoom({ capacity: 7, label: '  Grupo  ', number: '001', floor: '  Térreo ', notes: '' }),
    { capacity: 7, label: 'Grupo', number: '001', floor: 'Térreo', notes: null });
  assert.deepEqual(validateRoom({ capacity: 2 }), { capacity: 2, number: null, floor: null, notes: null });
  for (const input of [{ capacity: 0 }, { capacity: 101 }, { capacity: '2' }, { capacity: 2.5 },
    { capacity: 1, roomId: 1 }, { capacity: 1, floor: 2 }, { capacity: 1, notes: 'x'.repeat(801) }]) {
    assert.throws(() => validateRoom(input), { code: 'INVALID_LODGING' });
  }
});

const rooms = [{ id: 1, label: 'Duplo', number: '010', floor: 'Térreo', capacity: 2, notes: 'Acesso\npor elevador' }];
const passengers = [
  { id: 1, name: 'Luísa Borges', seatNumber: 1, roomId: 1, lodgingNotes: 'Precisa de cama baixa' },
  { id: 2, name: 'Ana Mendes', seatNumber: 2, roomId: null, lodgingNotes: 'Prefere sacada' },
  { id: 3, name: 'Pessoa sem hospedagem', seatNumber: 3, roomId: null, lodgingOptOut: true },
];
const tripData = { destination: 'Serra Negra', travelDate: '2026-12-12' };

test('relação de quartos inclui observações do quarto e exporta preferências sob demanda', async () => {
  for (const includePreferences of [false, true]) {
    const report = buildReport('lodging', 'name', tripData, passengers, [], null, undefined, { rooms, includePreferences });
    assert.deepEqual(report.totals.map(({ value }) => value), [1, 1, 1, 1, 1]);
    assert.deepEqual(report.sections[0].rows, [['Quarto 010', 'Térreo', 2, 'Acesso por elevador']]);
    assert.deepEqual(report.sections[2].rows, [includePreferences ? ['Ana Mendes', 'Prefere sacada'] : ['Ana Mendes']]);
    assert.deepEqual(report.sections[3].rows, [includePreferences ? ['Pessoa sem hospedagem', ''] : ['Pessoa sem hospedagem']]);
    const pdf = await pdfReport(report);
    assert.match(pdf.toString('latin1'), /\/MediaBox \[0 0 595\.28 841\.89\]/);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await excelReport(report));
    assert.deepEqual(workbook.getWorksheet('Quartos').lastRow.values.slice(1), report.sections[0].rows[0]);
    assert.deepEqual(workbook.getWorksheet('Hóspedes por quarto').lastRow.values.slice(1), report.sections[1].rows[0]);
    assert.deepEqual(workbook.getWorksheet('Aguardando quarto').lastRow.values.slice(1), report.sections[2].rows[0]);
    assert.deepEqual(workbook.getWorksheet('Não utilizará hotel').lastRow.values.slice(1), report.sections[3].rows[0]);
  }
});

test('PostgreSQL persiste hospedagem, serializa lotação e mantém pagamentos ao trocar hóspedes',
  { skip: process.env.RUN_DB_INTEGRATION !== '1' }, async () => {
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      const trip = await tripService.create({ ...tripData, seatCapacity: 40 });
      const otherTrip = await tripService.create({ destination: 'Outra', seatCapacity: 40 });
      const first = await passengerService.create(trip.id, 1, { name: 'Luísa Borges' });
      const second = await passengerService.create(trip.id, 2, { name: 'Ana Mendes' });
      const third = await passengerService.create(trip.id, 3, { name: 'Paulo Alves' });
      const outsider = await passengerService.create(otherTrip.id, 1, { name: 'Outra pessoa' });
      const { rooms: [one] } = await lodging.saveRoom(trip.id, null, { capacity: 1, label: 'Individual' });
      const { rooms: [, two] } = await lodging.saveRoom(trip.id, null, { capacity: 2 });
      const { rooms: [foreignRoom] } = await lodging.saveRoom(otherTrip.id, null, { capacity: 1 });
      const assign = (person, to, from = null, swapPassengerId = null) =>
        lodging.move(trip.id, person.id, { roomId: to, fromRoomId: from, swapPassengerId });

      await assert.rejects(assign(outsider, one.id), { code: 'PASSENGER_NOT_FOUND' });
      await assert.rejects(assign(first, foreignRoom.id), { code: 'ROOM_NOT_FOUND' });
      await lodging.updatePreferences(trip.id, first.id, { lodgingNotes: 'Cama baixa' });
      await lodging.updatePreferences(trip.id, third.id, { lodgingOptOut: true });
      await assert.rejects(assign(third, one.id), { code: 'LODGING_CONFLICT' });
      const results = await Promise.allSettled([assign(first, one.id), assign(second, one.id)]);
      assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
      assert.equal(results.find(result => result.status === 'rejected').reason.code, 'LODGING_CONFLICT');
      const [from, to] = results[0].status === 'fulfilled' ? [first, second] : [second, first];
      await assign(to, two.id);
      await assert.rejects(assign(from, two.id), { code: 'LODGING_CONFLICT' });
      await assert.rejects(lodging.deleteRoom(trip.id, one.id), { code: 'LODGING_CONFLICT' });
      await lodging.updatePreferences(trip.id, third.id, { lodgingOptOut: false });
      await assign(third, two.id);
      await assert.rejects(lodging.saveRoom(trip.id, two.id, { capacity: 1 }), { code: 'LODGING_CONFLICT' });
      await lodging.saveRoom(trip.id, two.id, { capacity: 2, number: '020', floor: '2', notes: 'Elevador' });
      await financeService.setTerms(trip.id, from.id, { agreedAmount: '50.00', complimentary: false }, 'hotel');
      const before = await financeService.register(trip.id, from.id, {
        amount: '25.00', method: 'PIX', paidOn: '2026-12-01', idempotencyKey: randomUUID(),
      }, 'hotel');
      await assert.rejects(assign(from, two.id, one.id), { code: 'LODGING_CONFLICT' });
      const swapped = await assign(from, two.id, one.id, to.id);
      assert.equal(swapped.passengers.find(person => person.id === from.id).roomId, two.id);
      assert.equal(swapped.passengers.find(person => person.id === to.id).roomId, one.id);
      assert.equal(swapped.passengers.find(person => person.id === first.id).lodgingNotes, 'Cama baixa');
      assert.deepEqual(await financeService.get(trip.id, from.id, 'hotel'), { ...before, roomId: two.id });
      const edited = await lodging.saveRoom(trip.id, one.id, { capacity: 1, number: '011' });
      assert.equal(edited.rooms.find(room => room.id === one.id).label, 'Individual');
      assert.equal((await loadReport(String(trip.id), 'lodging', 'seat')).totals[1].value, 3);

      const base = 'http://127.0.0.1:' + server.address().port + '/api/trips/' + trip.id;
      const state = await (await fetch(base + '/lodging')).json();
      assert.equal(state.rooms.find(room => room.id === two.id).number, '020');
      const excel = await fetch(base + '/reports/lodging/xlsx?preferences=1');
      assert.equal(excel.status, 200);
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(await excel.arrayBuffer());
      assert.equal(workbook.getWorksheet('Hóspedes por quarto').columnCount, 3);

      await assign(to, null, one.id);
      await lodging.deleteRoom(trip.id, one.id);
      const removal = await assign(from, null, two.id);
      const unassigned = removal.passengers.find(person => person.id === from.id);
      assert.equal(unassigned.roomId, null);
      assert.equal(unassigned.seatNumber, from.seatNumber);
      assert.equal(unassigned.name, from.name);
      assert.equal(removal.passengers.find(person => person.id === first.id).lodgingNotes, 'Cama baixa');
      assert.deepEqual(await financeService.get(trip.id, from.id, 'hotel'), { ...before, roomId: null });
      await assign(from, two.id);
      await financeService.setTerms(trip.id, from.id, { agreedAmount: '80.00', complimentary: false }, 'bus');
      const busBefore = await financeService.register(trip.id, from.id, {
        amount: '10.00', method: 'PIX', paidOn: '2026-12-01', idempotencyKey: randomUUID(),
      }, 'bus');
      const classify = confirmation => lodging.updatePreferences(trip.id, from.id, { lodgingOptOut: true, confirmation });
      await assert.rejects(classify(undefined), { code: 'LODGING_CONFLICT' });
      await assert.rejects(classify({ roomId: two.id, agreedAmount: '40.00', totalPaid: '25.00' }), { code: 'LODGING_CONFLICT' });
      assert.equal((await lodging.get(trip.id)).passengers.find(person => person.id === from.id).roomId, two.id);
      const classified = await classify({ roomId: two.id, agreedAmount: '50.00', totalPaid: '25.00' });
      assert.deepEqual(classified.passengers.find(person => person.id === from.id), { ...unassigned, lodgingOptOut: true });
      const hotelAfter = await financeService.get(trip.id, from.id, 'hotel');
      assert.equal(hotelAfter.agreedAmount, '0.00');
      assert.equal(hotelAfter.excess, '25.00');
      assert.equal(hotelAfter.status, 'Não utilizará hotel');
      assert.equal(hotelAfter.balance, '0.00');
      assert.deepEqual(hotelAfter.payments, before.payments);
      assert.deepEqual(await financeService.get(trip.id, from.id, 'bus'), busBefore);
      await assert.rejects(lodging.updatePreferences(trip.id, from.id, { lodgingOptOut: false }), { code: 'LODGING_CONFLICT' });
      const reverted = await lodging.updatePreferences(trip.id, from.id, { lodgingOptOut: false,
        confirmation: { roomId: null, agreedAmount: '0.00', totalPaid: '25.00' } });
      assert.deepEqual(reverted.passengers.find(person => person.id === from.id), unassigned);
      assert.deepEqual(await financeService.get(trip.id, from.id, 'hotel'), { ...before, roomId: null });
      await passengerService.remove(trip.id, third.id);
      assert.equal((await lodging.get(trip.id)).passengers.length, 2);
    } finally {
      await new Promise(resolve => server.close(resolve));
      await sequelize.close();
    }
  });
