import { QueryTypes, Transaction } from 'sequelize';
import sequelize from '../config/database.js';
import { Expense, ExpensePayment } from '../models/Expense.js';
import Trip from '../models/Trip.js';
import { cents, money } from './financeService.js';
import { AppError, requireOpenTrip } from './tripService.js';

export const expenseCategories = { bus: 'Ônibus', hotel: 'Hotel', food: 'Alimentação', other: 'Outros' };
const fail = (status, code, message) => { throw new AppError(status, code, message); };
const invalid = message => fail(400, 'INVALID_EXPENSE', message);
const conflict = message => fail(409, 'EXPENSE_CONFLICT', message);

function id(value) {
  if (!/^[1-9]\d*$/.test(String(value)) || Number(value) > 2147483647) invalid('Identificador inválido.');
  return Number(value);
}

function fields(input, allowed) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !allowed.includes(key))) {
    invalid('Confira os dados da despesa.');
  }
}

function text(value, limit, required = false) {
  if (value == null && !required) return null;
  if (typeof value !== 'string' || value.includes('\0') || value.trim().length > limit || (required && !value.trim())) {
    invalid('Confira os campos de texto.');
  }
  return value.trim() || null;
}

function date(value, required = false) {
  if (!required && (value == null || value === '')) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) invalid('Informe uma data válida.');
  const parsed = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(+parsed) || parsed.toISOString().slice(0, 10) !== value) invalid('Informe uma data válida.');
  return value;
}

function requestKey(value) {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    invalid('Reabra o formulário e tente novamente.');
  }
  return value.toLowerCase();
}

export function expenseInput(input, creating) {
  fields(input, ['description', 'category', 'amount', 'dueOn', 'notes', ...(creating ? ['idempotencyKey'] : [])]);
  if (typeof input.category !== 'string' || !Object.hasOwn(expenseCategories, input.category)) invalid('Escolha uma categoria.');
  return {
    description: text(input.description, 255, true), category: input.category,
    amount: money(cents(input.amount, { positive: true })), dueOn: date(input.dueOn), notes: text(input.notes, 800),
    ...(creating ? { idempotencyKey: requestKey(input.idempotencyKey) } : {}),
  };
}

function matches(row, values) {
  return Object.entries(values).every(([key, value]) => row[key] === value);
}

async function findExpense(tripId, expenseId, transaction) {
  const expense = await Expense.findOne({ where: { id: id(expenseId), tripId }, transaction });
  if (!expense) fail(404, 'EXPENSE_NOT_FOUND', 'Despesa não encontrada nesta viagem.');
  return expense;
}

async function paidFor(expenseId, transaction) {
  const payments = await ExpensePayment.findAll({ where: { expenseId }, attributes: ['amount'], transaction });
  return payments.reduce((sum, p) => sum + cents(p.amount), 0);
}

export function calculateExpenses(expenses, payments, receipts) {
  const byExpense = new Map();
  for (const payment of payments) {
    if (!byExpense.has(payment.expenseId)) byExpense.set(payment.expenseId, []);
    byExpense.get(payment.expenseId).push({ id: payment.id, amount: cents(payment.amount), paidOn: payment.paidOn });
  }
  const categories = Object.keys(expenseCategories).map(category => ({ category, contracted: 0, paid: 0, pending: 0 }));
  const rows = [];
  for (const expense of expenses) {
    const history = byExpense.get(expense.id) || [];
    const paid = history.reduce((sum, p) => sum + p.amount, 0);
    const archived = Boolean(expense.deletedAt);
    if (archived && !paid) continue;
    const contracted = archived ? paid : cents(expense.amount);
    const pending = contracted - paid;
    const category = categories.find(row => row.category === expense.category);
    category.contracted += contracted;
    category.paid += paid;
    category.pending += pending;
    rows.push({ id: expense.id, description: expense.description, category: expense.category,
      dueOn: expense.dueOn, notes: expense.notes, contracted, paid, pending, archived, history,
      status: archived ? 'Excluída' : pending === 0 ? 'Quitado' : paid ? 'Parcial' : 'Pendente',
    });
  }
  const received = receipts.reduce((sum, payment) => sum + cents(payment.amount), 0);
  const totals = Object.fromEntries(['contracted', 'paid', 'pending'].map(key => [key, categories.reduce((sum, row) => sum + row[key], 0)]));
  return { expenses: rows, categories, totals: { ...totals, received, cash: received - totals.paid, projected: received - totals.contracted } };
}

export async function readExpenses(tripId, transaction) {
  const expenses = await Expense.findAll({ where: { tripId }, paranoid: false, order: [['id', 'ASC']], transaction });
  const payments = expenses.length ? await ExpensePayment.findAll({
    where: { expenseId: expenses.map(expense => expense.id) }, order: [['paidOn', 'DESC'], ['id', 'DESC']], transaction,
  }) : [];
  const receipts = await sequelize.query(`
    SELECT payment.amount FROM "Payments" AS payment
    JOIN "Passengers" AS passenger ON passenger.id = payment."passengerId"
    WHERE passenger."tripId" = :tripId AND payment."canceledAt" IS NULL
  `, { replacements: { tripId }, type: QueryTypes.SELECT, transaction });
  return calculateExpenses(expenses, payments, receipts);
}

async function tripFor(tripId, transaction, lock = false) {
  const trip = await Trip.findByPk(id(tripId), { transaction, ...(lock ? { lock: transaction.LOCK.UPDATE } : {}) });
  if (!trip) fail(404, 'TRIP_NOT_FOUND', 'Viagem não encontrada.');
  return trip;
}
async function snapshot(trip, transaction) {
  return { destination: trip.destination, travelDate: trip.travelDate, closedAt: trip.closedAt, ...await readExpenses(trip.id, transaction) };
}
function mutate(tripId, action) {
  return sequelize.transaction(async transaction => {
    const trip = await tripFor(tripId, transaction, true);
    requireOpenTrip(trip);
    await action(trip.id, transaction);
    return snapshot(trip, transaction);
  });
}

export const expenseService = {
  get(tripId) {
    return sequelize.transaction({ isolationLevel: Transaction.ISOLATION_LEVELS.REPEATABLE_READ }, async transaction =>
      snapshot(await tripFor(tripId, transaction), transaction));
  },
  save(tripId, expenseId, input) {
    const creating = expenseId == null;
    const values = expenseInput(input, creating);
    return mutate(tripId, async (tripId, transaction) => {
      if (creating) {
        const existing = await Expense.findOne({ where: { tripId, idempotencyKey: values.idempotencyKey }, paranoid: false, transaction });
        if (!existing) await Expense.create({ tripId, ...values }, { transaction });
        else if (!matches(existing, values)) conflict('Esta solicitação já foi usada. Reabra o formulário.');
      } else {
        const expense = await findExpense(tripId, expenseId, transaction);
        if (cents(values.amount) < await paidFor(expense.id, transaction)) conflict('O valor total deve cobrir os pagamentos já registrados.');
        await expense.update(values, { transaction });
      }
    });
  },
  remove(tripId, expenseId) {
    return mutate(tripId, async (tripId, transaction) => {
      const expense = await findExpense(tripId, expenseId, transaction);
      await expense.destroy({ transaction });
    });
  },
  pay(tripId, expenseId, input) {
    fields(input, ['amount', 'paidOn', 'idempotencyKey']);
    const amount = cents(input.amount, { positive: true });
    const values = { amount: money(amount), paidOn: date(input.paidOn, true), idempotencyKey: requestKey(input.idempotencyKey) };
    return mutate(tripId, async (tripId, transaction) => {
      const expense = await findExpense(tripId, expenseId, transaction);
      const existing = await ExpensePayment.findOne({ where: { expenseId: expense.id, idempotencyKey: values.idempotencyKey }, transaction });
      if (existing) {
        if (!matches(existing, values)) conflict('Esta solicitação já foi usada. Reabra o formulário.');
        return;
      }
      if (amount + await paidFor(expense.id, transaction) > cents(expense.amount)) conflict('O pagamento é maior que o saldo devedor.');
      await ExpensePayment.create({ expenseId: expense.id, ...values }, { transaction });
    });
  },
};
