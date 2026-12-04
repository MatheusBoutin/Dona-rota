import { Op, Transaction } from 'sequelize';
import sequelize from '../config/database.js';
import Trip from '../models/Trip.js';
import Passenger from '../models/Passenger.js';
import Payment from '../models/Payment.js';
import { AppError, requireOpenTrip } from './tripService.js';
import { personInclude, withPerson } from './personService.js';

const fail = (status, code, message) => { throw new AppError(status, code, message); };
export const validId = value => {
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

export async function lockedPassenger(tripId, passengerId, transaction, { allowClosed = false } = {}) {
  const trip = await Trip.findByPk(validId(tripId), { transaction, lock: transaction.LOCK.UPDATE });
  if (!trip) fail(404, 'TRIP_NOT_FOUND', 'Viagem não encontrada.');
  if (!allowClosed) requireOpenTrip(trip);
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
export const financeAttributes = ['tripId', 'agreedAmount', 'complimentary', 'busAmount', 'hotelAmount',
  'hotelRate', 'lodgingOptOut', 'roomId', 'busCourtesyNote', 'hotelCourtesyNote', 'legacyTermsReviewed'];
function validateCategory(category) {
  if (category !== null && (typeof category !== 'string' || !Object.hasOwn(categoryAmounts, category))) fail(400, 'INVALID_CATEGORY', 'Escolha uma categoria válida.');
}
async function details(passenger, transaction, category, lockPayments = false) {
  const payments = await Payment.findAll({
    where: { passengerId: passenger.id, category }, order: [['id', 'ASC']], transaction,
    ...(lockPayments ? { lock: transaction.LOCK.UPDATE } : {}),
  });
  return summarizeCategory(passenger, payments, category);
}
export { details as loadCategoryFinance };
export function summarizeCategory(passenger, payments, category) {
  if (category === null) return summarizeFinance(passenger, payments);
  const amount = passenger[categoryAmounts[category]] ?? null;
  const hotel = category === 'hotel';
  const rate = hotel ? passenger.hotelRate ?? (amount != null && cents(amount) === 0 ? 'courtesy' : 'full') : null;
  const optedOut = hotel && passenger.lodgingOptOut;
  const complimentary = !optedOut && (hotel ? rate === 'courtesy' : amount != null && cents(amount) === 0);
  const detail = summarizeFinance({
    id: passenger.id, tripId: passenger.tripId,
    agreedAmount: optedOut || complimentary ? '0.00' : rate === 'half' && amount != null ? money(Math.ceil(cents(amount) / 2)) : amount,
    complimentary,
  }, payments);
  return {
    ...detail, status: optedOut ? 'Não utilizará hotel' : detail.status,
    courtesyNote: complimentary ? passenger[hotel ? 'hotelCourtesyNote' : 'busCourtesyNote'] ?? null : null,
    ...(hotel ? { rate: optedOut ? 'none' : rate, referenceAmount: amount === '0.00' ? null : amount, roomId: passenger.roomId ?? null } : {}),
  };
}
export function summarizeFinance(passenger, payments) {
  const paidCents = payments.reduce((sum, payment) => sum + (payment.canceledAt ? 0 : cents(payment.amount)), 0);
  const agreedCents = cents(passenger.agreedAmount, { optional: true });
  const balanceCents = agreedCents == null ? null : Math.max(0, agreedCents - paidCents);
  const status = passenger.complimentary ? 'Cortesia' : agreedCents == null ? 'Sem valor definido' : paidCents >= agreedCents ? 'Quitado' : paidCents === 0 ? 'Pendente' : 'Parcial';
  return {
    passengerId: passenger.id, tripId: passenger.tripId, complimentary: passenger.complimentary,
    agreedAmount: agreedCents == null ? null : money(agreedCents), totalPaid: money(paidCents),
    balance: balanceCents == null ? null : money(balanceCents), status,
    excess: money(agreedCents == null ? 0 : Math.max(0, paidCents - agreedCents)),
    progress: agreedCents ? Math.min(100, Math.floor(paidCents * 100 / agreedCents)) : 0,
    payments: payments.map(payment => ({ id: payment.id, amount: payment.amount, method: payment.method, paidOn: payment.paidOn, notes: payment.notes, canceledAt: payment.canceledAt, createdAt: payment.createdAt })),
  };
}

export function passengerFinance(passenger, payments) {
  const [bus, hotel, legacy] = ['bus', 'hotel', null].map(category =>
    summarizeCategory(passenger, payments.filter(payment => (payment.category ?? null) === category), category));
  const configured = [bus, hotel].some(detail => detail.agreedAmount != null && detail.status !== 'Não utilizará hotel');
  const usesLegacyTerms = !configured && !passenger.legacyTermsReviewed;
  const charges = usesLegacyTerms ? [legacy] : [bus, hotel];
  const sum = (items, key) => items.reduce((total, detail) => total + (cents(detail[key], { optional: true }) ?? 0), 0);
  const total = sum(charges, 'agreedAmount');
  const outstanding = sum(charges, 'balance');
  const hasPrice = charges.some(detail => detail.agreedAmount != null || detail.complimentary);
  const onlyCourtesy = total === 0 && charges.some(detail => detail.complimentary);
  return {
    bus, hotel, legacy, usesLegacyTerms,
    legacyTermsPending: !passenger.legacyTermsReviewed && (legacy.agreedAmount != null || legacy.complimentary),
    summary: {
      agreedAmount: hasPrice ? money(total) : null, totalPaid: money(sum([bus, hotel, legacy], 'totalPaid')),
      balance: hasPrice ? money(outstanding) : null,
      excess: money(sum(usesLegacyTerms ? [bus, hotel, legacy] : [bus, hotel], 'excess')),
      status: onlyCourtesy ? 'Cortesia' : !hasPrice ? 'Sem valor definido' :
        outstanding === 0 ? 'Quitado' : outstanding < total ? 'Parcial' : 'Pendente',
      needsReview: (!passenger.legacyTermsReviewed && (legacy.agreedAmount != null || legacy.complimentary)) ||
        legacy.payments.some(payment => !payment.canceledAt),
    },
  };
}

async function readOverview(tripId, passengerId) {
  return sequelize.transaction({ isolationLevel: Transaction.ISOLATION_LEVELS.REPEATABLE_READ }, async transaction => {
    const trip = await Trip.findByPk(validId(tripId), { transaction });
    if (!trip) fail(404, 'TRIP_NOT_FOUND', 'Viagem não encontrada.');
    const where = { tripId: trip.id, ...(passengerId == null ? {} : { id: validId(passengerId) }) };
    const passengers = await Passenger.findAll({
      attributes: ['id', 'seatNumber', ...financeAttributes], include: personInclude(['name']),
      where, order: [['seatNumber', 'ASC']], transaction,
    });
    if (passengerId != null && !passengers.length) fail(404, 'PASSENGER_NOT_FOUND', 'Passageiro não encontrado nesta viagem.');
    const byPassenger = new Map(passengers.map(passenger => [passenger.id, []]));
    if (passengers.length) {
      const payments = await Payment.findAll({
        where: { passengerId: { [Op.in]: [...byPassenger.keys()] } }, order: [['id', 'ASC']], transaction,
      });
      for (const payment of payments) byPassenger.get(payment.passengerId).push(payment);
    }
    const rows = passengers.map(record => {
      const passenger = withPerson(record);
      const { id, name, seatNumber } = passenger;
      const detail = passengerFinance(passenger, byPassenger.get(id));
      return { id, name, seatNumber, ...(passengerId == null ? { summary: detail.summary } : { ...detail, closedAt: trip.closedAt }) };
    });
    return passengerId == null ? { trip: { id: trip.id, destination: trip.destination, closedAt: trip.closedAt }, passengers: rows } : rows[0];
  });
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
  list: tripId => readOverview(tripId),
  overview: (tripId, passengerId) => readOverview(tripId, passengerId),
  async reviewLegacyTerms(tripId, passengerId, confirmation) {
    return sequelize.transaction(async transaction => {
      const passenger = await lockedPassenger(tripId, passengerId, transaction);
      const bus = summarizeCategory(passenger, [], 'bus');
      const hotel = summarizeCategory(passenger, [], 'hotel');
      if (bus.agreedAmount == null || hotel.agreedAmount == null) {
        fail(409, 'CATEGORY_TERMS_REQUIRED', 'Defina os valores ou as condições de ônibus e hotel antes de concluir a conferência.');
      }
      if (confirmation?.busAmount !== bus.agreedAmount || confirmation?.hotelAmount !== hotel.agreedAmount ||
          confirmation?.legacyAmount !== passenger.agreedAmount || confirmation?.legacyCourtesy !== passenger.complimentary ||
          confirmation?.hotelRate !== hotel.rate) {
        fail(409, 'LEGACY_REVIEW_CHANGED', 'Os valores mudaram. Atualize a página e confira novamente.');
      }
      await passenger.update({ legacyTermsReviewed: true }, { transaction });
    });
  },
  async get(tripId, passengerId, category = null) {
    validateCategory(category);
    return details(await findPassenger(tripId, passengerId), undefined, category);
  },
  async setTerms(tripId, passengerId, input, category = null) {
    validateCategory(category);
    if (category !== null) return setCategoryTerms(tripId, passengerId, input, category);
    if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !['agreedAmount', 'complimentary'].includes(key)) || typeof input.complimentary !== 'boolean' || !Object.hasOwn(input, 'agreedAmount')) fail(400, 'VALIDATION_ERROR', 'Confira o valor acordado.');
    const amount = cents(input.agreedAmount, { optional: true, positive: true });
    if (input.complimentary && amount != null) fail(400, 'VALIDATION_ERROR', 'Cortesia não possui valor contratado.');
    return sequelize.transaction(async transaction => {
      const passenger = await lockedPassenger(tripId, passengerId, transaction);
      const current = await details(passenger, transaction, category);
      const paid = cents(current.totalPaid);
      if (paid > 0 && (input.complimentary || amount == null || amount < paid)) fail(409, 'AMOUNT_BELOW_PAID', 'O valor acordado não pode ficar abaixo do total recebido. Cancele os pagamentos antes de marcar cortesia.');
      const value = amount == null ? null : money(amount);
      await passenger.update({ agreedAmount: value, complimentary: input.complimentary, legacyTermsReviewed: false }, { transaction });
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

async function setCategoryTerms(tripId, passengerId, input, category) {
  const hotel = category === 'hotel';
  const keys = ['agreedAmount', 'complimentary', 'courtesyNote', 'confirmation', ...(hotel ? ['rate'] : [])];
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(key => !keys.includes(key)) || typeof input.complimentary !== 'boolean' ||
      !Object.hasOwn(input, 'agreedAmount')) fail(400, 'VALIDATION_ERROR', 'Confira as condições do pagamento.');
  const rate = hotel ? input.rate ?? (input.complimentary ? 'courtesy' : 'full') : null;
  if (hotel && (!['full', 'half', 'courtesy', 'none'].includes(rate) || (rate === 'courtesy') !== input.complimentary)) {
    fail(400, 'INVALID_HOTEL_RATE', 'Selecione uma tarifa de hotel válida.');
  }
  const amount = cents(input.agreedAmount, { optional: true, positive: true });
  if (rate === 'half' && amount == null) fail(400, 'HOTEL_REFERENCE_REQUIRED', 'Informe a tarifa integral de referência.');
  if (!hotel && input.complimentary && amount != null) fail(400, 'VALIDATION_ERROR', 'Cortesia de ônibus não possui valor contratado.');
  const note = input.courtesyNote;
  if (note != null && (typeof note !== 'string' || note.length > 500 || note.includes('\0'))) {
    fail(400, 'VALIDATION_ERROR', 'Informe uma observação de até 500 caracteres.');
  }
  const value = amount == null ? null : money(amount);

  return sequelize.transaction(async transaction => {
    const passenger = await lockedPassenger(tripId, passengerId, transaction);
    const current = await details(passenger, transaction, category);
    const legacy = await details(passenger, transaction, null);
    const terms = hotel ? {
      hotelAmount: rate === 'none' || (rate === 'courtesy' && value == null) ? current.referenceAmount : value,
      hotelRate: rate === 'none' ? passenger.hotelRate ?? (current.complimentary ? 'courtesy' : 'full') : rate,
      lodgingOptOut: rate === 'none',
      hotelCourtesyNote: rate === 'none' ? passenger.hotelCourtesyNote : input.complimentary ? note?.trim() || null : null,
      ...(rate === 'none' ? { roomId: null } : {}),
    } : {
      busAmount: input.complimentary ? '0.00' : value,
      busCourtesyNote: input.complimentary ? note?.trim() || null : null,
    };
    if (hotel && terms.hotelAmount !== passenger.hotelAmount) terms.hotelUsesDefault = false;
    if (!hotel && terms.busAmount !== passenger.busAmount) terms.busUsesDefault = false;
    const next = summarizeCategory({ ...passenger.get({ plain: true }), ...terms }, current.payments, category);
    const pricingChanged = current.agreedAmount !== next.agreedAmount || current.rate !== next.rate || current.complimentary !== next.complimentary;
    const releasingRoom = hotel && rate === 'none' && current.roomId != null;
    if (releasingRoom || (pricingChanged && (cents(current.totalPaid) > 0 || cents(legacy.totalPaid) > 0))) {
      const confirmation = input.confirmation;
      if (confirmation?.agreedAmount !== current.agreedAmount || confirmation?.totalPaid !== current.totalPaid ||
          confirmation?.legacyPaid !== legacy.totalPaid || confirmation?.status !== current.status ||
          (hotel && (confirmation?.roomId !== current.roomId || confirmation?.rate !== current.rate ||
            confirmation?.referenceAmount !== current.referenceAmount))) {
        fail(409, 'CONFIRM_TERMS_CHANGE', 'Confira os valores recebidos e confirme a alteração com os dados atualizados.');
      }
    }
    if (current.totalPaid !== '0.00' && next.agreedAmount == null) {
      fail(409, 'PRICE_REQUIRED_WITH_PAYMENTS', 'Informe um valor acordado ou selecione uma condição que zere a cobrança.');
    }
    await passenger.update(terms, { transaction });
    return next;
  });
}
