import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import ExcelJS from 'exceljs';
import app from '../app.js';
import sequelize from '../src/config/database.js';
import { calculateExpenses, expenseInput, expenseService } from '../src/services/expenseService.js';
import { financeService } from '../src/services/financeService.js';
import { passengerService } from '../src/services/passengerService.js';
import { tripService } from '../src/services/tripService.js';

const values = { description: 'Hotel Serra', category: 'hotel', amount: '150.30', dueOn: '2026-12-20', notes: 'Reserva' };
const payment = (amount, paidOn = '2026-12-15') => ({ amount, paidOn, idempotencyKey: randomUUID() });

test('valida despesas e calcula saldos com precisão de centavos', () => {
  assert.equal(expenseInput({ ...values, dueOn: '', notes: '' }, false).dueOn, null);
  for (const invalid of [{ category: 'aviao' }, { amount: '1.001' }, { amount: '0' }, { dueOn: '2026-02-30' }, { description: '  ' }]) {
    assert.throws(() => expenseInput({ ...values, ...invalid }, false));
  }
  const result = calculateExpenses([
    { id: 1, ...values }, { id: 2, ...values, category: 'food', amount: '20.10' },
  ], [{ expenseId: 1, amount: '50.20' }], [{ amount: '40.30' }, { amount: '10.10' }]);
  assert.deepEqual(result.totals, { received: 5040, contracted: 17040, paid: 5020, pending: 12020, cash: 20, projected: -12000 });
  assert.deepEqual(result.expenses.map(row => row.status), ['Parcial', 'Pendente']);
});

test('PostgreSQL persiste pagamentos de fornecedores, evita duplicidade e alimenta o fechamento', {
  skip: process.env.RUN_DB_INTEGRATION !== '1',
}, async () => {
  const trip = await tripService.create({ destination: 'Serra Negra', seatCapacity: 40 });
  const other = await tripService.create({ destination: 'Outro destino' });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const passenger = await passengerService.create(trip.id, 1, { name: 'Ana Vianna' });
    await financeService.setTerms(trip.id, passenger.id, { agreedAmount: '200.00', complimentary: false });
    const firstReceipt = await financeService.register(trip.id, passenger.id, { ...payment('130.50'), method: 'PIX' });
    const canceled = await financeService.register(trip.id, passenger.id, { ...payment('10.00'), method: 'PIX' });
    await financeService.cancel(trip.id, passenger.id, canceled.payments.at(-1).id);
    await financeService.setTerms(trip.id, passenger.id, { agreedAmount: '40.00', complimentary: false,
      confirmation: { agreedAmount: null, totalPaid: '0.00', legacyPaid: '130.50', status: 'Sem valor definido' } }, 'bus');
    await financeService.register(trip.id, passenger.id, { ...payment('25.00'), method: 'Dinheiro' }, 'bus');

    const base = 'http://127.0.0.1:' + server.address().port + '/api/trips/' + trip.id;
    const request = { ...values, idempotencyKey: randomUUID() };
    const response = await fetch(base + '/expenses', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request),
    });
    assert.equal(response.status, 201);
    const { expenses: [expense] } = await response.json();
    assert.equal(expense.status, 'Pendente');
    assert.equal((await expenseService.save(trip.id, null, request)).expenses.length, 1);
    await assert.rejects(expenseService.save(trip.id, null, { ...request, description: 'Outro' }), { code: 'EXPENSE_CONFLICT' });
    await assert.rejects(expenseService.pay(other.id, expense.id, payment('1.00')), { code: 'EXPENSE_NOT_FOUND' });
    const partial = payment('50.20');
    await expenseService.pay(trip.id, expense.id, partial);
    const partialState = await expenseService.pay(trip.id, expense.id, partial);
    assert.equal(partialState.expenses[0].history.length, 1);
    assert.equal(partialState.expenses[0].status, 'Parcial');
    await assert.rejects(expenseService.save(trip.id, expense.id, { ...values, amount: '50.19' }), { code: 'EXPENSE_CONFLICT' });
    const outcomes = await Promise.allSettled([
      expenseService.pay(trip.id, expense.id, payment('100.10')),
      expenseService.pay(trip.id, expense.id, payment('100.10')),
    ]);
    assert.equal(outcomes.filter(item => item.status === 'fulfilled').length, 1);
    assert.equal((await expenseService.get(trip.id)).expenses[0].status, 'Quitado');
    assert.equal((await financeService.get(trip.id, passenger.id)).totalPaid, firstReceipt.totalPaid);

    const added = await expenseService.save(trip.id, null, { ...values, category: 'food', description: 'Almoço', amount: '99.20', idempotencyKey: randomUUID() });
    const restaurant = added.expenses.find(row => row.category === 'food');
    await expenseService.pay(trip.id, restaurant.id, payment('30.10'));
    const archived = await expenseService.remove(trip.id, restaurant.id);
    assert.deepEqual(archived.totals, { contracted: 18040, paid: 18040, pending: 0, received: 15550, cash: -2490, projected: -2490 });
    assert.equal(archived.expenses.at(-1).history.length, 1);
    assert.equal(archived.expenses.at(-1).archived, true);
    await expenseService.save(trip.id, expense.id, { ...values, amount: '190.50', description: 'Hospedagem revisada' });

    const xlsx = await fetch(base + '/reports/closing/xlsx');
    assert.equal(xlsx.status, 200);
    assert.equal(xlsx.headers.get('cache-control'), 'no-store');
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await xlsx.arrayBuffer());
    const summary = book.getWorksheet('Resumo financeiro');
    const lines = summary.getRows(summary.views[0].ySplit + 1, 6);
    assert.deepEqual(lines.map(row => row.getCell(2).value), [155.5, 220.6, 180.4, 40.2, -24.9, -65.1]);
    const category = book.getWorksheet('Despesas por categoria');
    assert.deepEqual(category.getRow(category.views[0].ySplit + 2).values.slice(1), ['Hotel', 190.5, 150.3, 40.2]);
    const pdf = await fetch(base + '/reports/closing/pdf');
    assert.equal(pdf.status, 200);
    const file = Buffer.from(await pdf.arrayBuffer());
    assert.match(file.toString('latin1'), /^%PDF-/);
    assert.match(file.toString('latin1'), /\/MediaBox \[0 0 595\.28 841\.89\]/);
    const current = await expenseService.get(other.id);
    assert.equal(current.totals.received, 0);
    assert.equal(current.expenses.length, 0);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await sequelize.close();
  }
});
