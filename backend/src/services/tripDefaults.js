import { createHash } from 'node:crypto';
import { Op } from 'sequelize';
import Passenger from '../models/Passenger.js';
import Payment from '../models/Payment.js';
import { cents, summarizeCategory } from './financeService.js';
import { personInclude, withPerson } from './personService.js';
import { AppError } from './tripService.js';

export const defaultFields = ['defaultBusAmount', 'defaultHotelAmount'];

function plan(passenger, payments, defaults) {
  const bus = defaults.defaultBusAmount, hotel = defaults.defaultHotelAmount;
  const untouched = passenger.busAmount == null && passenger.hotelAmount == null &&
    !passenger.hotelRate && !passenger.complimentary && !passenger.lodgingOptOut;
  const legacy = passenger.agreedAmount != null && !passenger.legacyTermsReviewed;
  if (legacy) {
    if (!untouched || payments.length || bus == null || hotel == null ||
        cents(passenger.agreedAmount) !== cents(bus) + cents(hotel)) return {};
    return { busAmount: bus, hotelAmount: hotel, hotelRate: 'full',
      busUsesDefault: true, hotelUsesDefault: true, legacyTermsReviewed: true };
  }
  if (passenger.complimentary && !passenger.legacyTermsReviewed) return {};
  const assign = {};
  const unpriced = untouched && !payments.length && !passenger.legacyTermsReviewed;
  if ((passenger.busUsesDefault || unpriced) && passenger.busAmount !== '0.00' && bus !== passenger.busAmount) {
    assign.busAmount = bus;
    assign.busUsesDefault = true;
  }
  if ((passenger.hotelUsesDefault || unpriced) && !passenger.lodgingOptOut &&
      passenger.hotelRate !== 'courtesy' && passenger.hotelAmount !== '0.00' && hotel !== passenger.hotelAmount) {
    assign.hotelAmount = hotel;
    assign.hotelUsesDefault = true;
  }
  return assign;
}

export async function updatePassengerDefaults(trip, defaults, mode, confirmation, transaction) {
  const rows = await Passenger.findAll({
    where: { tripId: trip.id }, include: personInclude(['name']), order: [['id', 'ASC']], transaction,
  });
  if (!rows.length) return;
  const payments = await Payment.findAll({
    where: { passengerId: { [Op.in]: rows.map(row => row.id) } }, order: [['id', 'ASC']], transaction,
  });
  const byPassenger = new Map(rows.map(row => [row.id, []]));
  for (const payment of payments) byPassenger.get(payment.passengerId).push(payment);
  const updates = [], review = [], snapshots = [];
  for (const row of rows) {
    const passenger = withPerson(row);
    const records = byPassenger.get(row.id);
    const changes = plan(passenger, records, defaults);
    const categories = ['bus', 'hotel'].filter(category => Object.hasOwn(changes, category + 'Amount'));
    if (!categories.length) continue;
    let requiresReview = false;
    const effects = categories.map(category => {
      const scoped = records.filter(record => record.category === category);
      const before = summarizeCategory(passenger, scoped, category);
      const after = summarizeCategory({ ...passenger, ...changes }, scoped, category);
      if (records.length || before.rate === 'half') requiresReview = true;
      const blocked = after.agreedAmount == null && (cents(before.totalPaid) > 0 || before.rate === 'half');
      if (blocked) {
        delete changes[category + 'Amount'];
        delete changes[category + 'UsesDefault'];
      }
      return { category, before: before.agreedAmount, after: after.agreedAmount, paid: before.totalPaid,
        excess: after.excess, half: before.rate === 'half', blocked };
    });
    if (requiresReview) {
      review.push({ id: row.id, name: passenger.name, seatNumber: row.seatNumber, effects });
      snapshots.push([row.id, row.updatedAt, records.map(record => [record.id, record.amount, record.category, record.canceledAt])]);
    }
    updates.push({ row, changes, requiresReview });
  }
  const token = createHash('sha256').update(JSON.stringify([trip.id, defaults, review, snapshots])).digest('hex');
  if (mode !== 'safe' && review.length && token !== confirmation) {
    throw new AppError(409, 'DEFAULTS_REVIEW_REQUIRED', 'Confira as tarifas especiais e os pagamentos antes de aplicar os valores.', { review, token });
  }
  for (const { row, changes, requiresReview } of updates) {
    if (mode !== 'safe' || !requiresReview) await row.update(changes, { transaction });
  }
}
