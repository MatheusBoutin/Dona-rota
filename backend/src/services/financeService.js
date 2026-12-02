import sequelize from '../config/database.js';
import Trip from '../models/Trip.js';
import Passenger from '../models/Passenger.js';
import Payment from '../models/Payment.js';
import { AppError } from './tripService.js';

const fail = (status, code, message) => { throw new AppError(status, code, message); };
const validId = value => {
  if (!/^[1-9]\d*$/.test(String(value))) fail(400, 'INVALID_ID', 'Identificador inválido.');
  return Number(value);
};
export function cents(value, { positive = false, optional = false } = {}) {
  if (optional && (value == null || value === '')) return null;
  const text = String(value);
  if (!/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/.test(text)) fail(400, 'INVALID_AMOUNT', 'Informe um valor válido com até duas casas decimais.');
  const [whole, fraction = ''] = text.split('.');
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(amount) || (positive && amount === 0)) fail(400, 'INVALID_AMOUNT', 'O valor deve ser maior que zero.');
  return amount;
}
export const money = amount => `${Math.floor(amount / 100)}.${String(amount % 100).padStart(2, '0')}`;

async function lockedPassenger(tripId, passengerId, transaction) {
  const trip = await Trip.findByPk(validId(tripId), { transaction, lock: transaction.LOCK.UPDATE });
  if (!trip) fail(404, 'TRIP_NOT_FOUND', 'Viagem não encontrada.');
  const passenger = await Passenger.findOne({ where: { id: validId(passengerId), tripId: trip.id }, transaction, lock: transaction.LOCK.UPDATE });
  if (!passenger) fail(404, 'PASSENGER_NOT_FOUND', 'Passageiro não encontrado nesta viagem.');
  return passenger;
}
async function findPassenger(tripId, passengerId) {
  const trip = await Trip.findByPk(validId(tripId));
  if (!trip) fail(404, 'TRIP_NOT_FOUND', 'Viagem não encontrada.');
  const passenger = await Passenger.findOne({ where: { id: validId(passengerId), tripId: trip.id } });
  if (!passenger) fail(404, 'PASSENGER_NOT_FOUND', 'Passageiro não encontrado nesta viagem.');
  return passenger;
}
export const categoryAmounts = { bus: 'busAmount', hotel: 'hotelAmount' };
function validateCategory(category) {
  if (category !== null && (typeof category !== 'string' || !Object.hasOwn(categoryAmounts, category))) fail(400, 'INVALID_CATEGORY', 'Escolha uma categoria válida.');
}
async function details(passenger, transaction, category) {
  const payments = await Payment.findAll({ where: { passengerId: passenger.id, category }, order: [['id', 'ASC']], transaction });
  return summarizeCategory(passenger, payments, category);
}
export { details as loadCategoryFinance };
export function summarizeCategory(passenger, payments, category) {
  if (category === null) return summarizeFinance(passenger, payments);
  const amount = passenger[categoryAmounts[category]] ?? null;
  return summarizeFinance({
    id: passenger.id, tripId: passenger.tripId,
    agreedAmount: amount, complimentary: amount != null && cents(amount) === 0,
  }, payments);
}
export function summarizeFinance(passenger, payments) {
  const paidCents = payments.reduce((sum, payment) => sum + (payment.canceledAt ? 0 : cents(payment.amount)), 0);
  const agreedCents = cents(passenger.agreedAmount, { optional: true });
  const balanceCents = agreedCents == null ? null : Math.max(0, agreedCents - paidCents);
  const status = passenger.complimentary ? 'Cortesia' : agreedCents == null ? 'Sem valor definido' : paidCents === 0 ? 'Pendente' : paidCents < agreedCents ? 'Parcial' : 'Quitado';
  return {
    passengerId: passenger.id, tripId: passenger.tripId, complimentary: passenger.complimentary,
    agreedAmount: agreedCents == null ? null : money(agreedCents), totalPaid: money(paidCents),
    balance: balanceCents == null ? null : money(balanceCents), status,
    progress: agreedCents ? Math.min(100, Math.floor(paidCents * 100 / agreedCents)) : 0,
    payments: payments.map(payment => ({ id: payment.id, amount: payment.amount, method: payment.method, paidOn: payment.paidOn, notes: payment.notes, canceledAt: payment.canceledAt, createdAt: payment.createdAt })),
  };
}
function validatePayment(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !['amount', 'method', 'paidOn', 'notes', 'idempotencyKey'].includes(key))) fail(400, 'VALIDATION_ERROR', 'Confira os dados do pagamento.');
  const amount = cents(input.amount, { positive: true });
  if (!['PIX', 'Dinheiro', 'Cartão', 'Outro'].includes(input.method)) fail(400, 'VALIDATION_ERROR', 'Escolha a forma de pagamento.');
  const date = input.paidOn;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`)) || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) fail(400, 'VALIDATION_ERROR', 'Informe uma data válida.');
  if (input.notes != null && (typeof input.notes !== 'string' || input.notes.length > 1000)) fail(400, 'VALIDATION_ERROR', 'A observação deve ter até 1000 caracteres.');
  if (typeof input.idempotencyKey !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.idempotencyKey)) fail(400, 'VALIDATION_ERROR', 'Reabra o formulário e tente novamente.');
  return { amount: money(amount), method: input.method, paidOn: date, notes: input.notes?.trim() || null, idempotencyKey: input.idempotencyKey };
}
export const financeService = {
  async get(tripId, passengerId, category = null) {
    validateCategory(category);
    return details(await findPassenger(tripId, passengerId), undefined, category);
  },
  async setTerms(tripId, passengerId, input, category = null) {
    validateCategory(category);
    if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !['agreedAmount', 'complimentary'].includes(key)) || typeof input.complimentary !== 'boolean' || !Object.hasOwn(input, 'agreedAmount')) fail(400, 'VALIDATION_ERROR', 'Confira o valor acordado.');
    const amount = cents(input.agreedAmount, { optional: true, positive: true });
    if (input.complimentary && amount != null) fail(400, 'VALIDATION_ERROR', 'Cortesia não possui valor contratado.');
    return sequelize.transaction(async transaction => {
      const passenger = await lockedPassenger(tripId, passengerId, transaction);
      const current = await details(passenger, transaction, category);
      const paid = cents(current.totalPaid);
      if (paid > 0 && (input.complimentary || amount == null || amount < paid)) fail(409, 'AMOUNT_BELOW_PAID', 'O valor acordado não pode ficar abaixo do total recebido. Cancele os pagamentos antes de marcar cortesia.');
      const value = amount == null ? null : money(amount);
      const terms = category === null
        ? { agreedAmount: value, complimentary: input.complimentary }
        : { [categoryAmounts[category]]: input.complimentary ? '0.00' : value };
      await passenger.update(terms, { transaction });
      return details(passenger, transaction, category);
    });
  },
  async register(tripId, passengerId, input, category = null) {
    validateCategory(category);
    const data = validatePayment(input);
    return sequelize.transaction(async transaction => {
      const passenger = await lockedPassenger(tripId, passengerId, transaction);
      const existing = await Payment.findOne({ where: { passengerId: passenger.id, idempotencyKey: data.idempotencyKey }, transaction });
      if (existing) {
        if (existing.category !== category || existing.amount !== data.amount || existing.method !== data.method || existing.paidOn !== data.paidOn || (existing.notes || null) !== data.notes) fail(409, 'DUPLICATE_REQUEST', 'Esta solicitação já foi usada com outros dados. Abra um novo pagamento.');
        return details(passenger, transaction, category);
      }
      const current = await details(passenger, transaction, category);
      if (current.complimentary || current.agreedAmount == null) fail(409, 'PRICE_UNDEFINED', 'Defina o valor acordado antes de registrar pagamento.');
      if (cents(data.amount) > cents(current.balance)) fail(409, 'PAYMENT_EXCEEDS_BALANCE', 'O pagamento é maior que o saldo devedor.');
      await Payment.create({ passengerId: passenger.id, category, ...data }, { transaction });
      return details(passenger, transaction, category);
    });
  },
  async cancel(tripId, passengerId, paymentId, category = null) {
    validateCategory(category);
    return sequelize.transaction(async transaction => {
      const passenger = await lockedPassenger(tripId, passengerId, transaction);
      const payment = await Payment.findOne({ where: { id: validId(paymentId), passengerId: passenger.id, category }, transaction });
      if (!payment) fail(404, 'PAYMENT_NOT_FOUND', 'Pagamento não encontrado.');
      if (!payment.canceledAt) await payment.update({ canceledAt: new Date() }, { transaction });
      return details(passenger, transaction, category);
    });
  },
};
