import { Transaction } from 'sequelize';
import sequelize from '../config/database.js';
import Trip from '../models/Trip.js';
import Passenger from '../models/Passenger.js';
import Payment from '../models/Payment.js';
import { cents, money, passengerFinance, validId } from './financeService.js';
import { readExpenses } from './expenseService.js';
import { AppError } from './tripService.js';

export function getTripSummary(id) {
  return sequelize.transaction({ isolationLevel: Transaction.ISOLATION_LEVELS.REPEATABLE_READ }, async transaction => {
    const trip = await Trip.findByPk(validId(id), { transaction });
    if (!trip) throw new AppError(404, 'TRIP_NOT_FOUND', 'Viagem não encontrada.');
    const passengers = await Passenger.findAll({ where: { tripId: trip.id }, transaction });
    const byPassenger = new Map(passengers.map(passenger => [passenger.id, []]));
    if (passengers.length) {
      const payments = await Payment.findAll({ where: { passengerId: [...byPassenger.keys()] }, transaction });
      for (const payment of payments) byPassenger.get(payment.passengerId).push(payment);
    }
    const { totals } = await readExpenses(trip.id, transaction);
    let occupiedSeats = 0, balance = 0, pendingPayments = 0, awaitingRoom = 0;
    for (const passenger of passengers) {
      if (passenger.seatNumber != null) occupiedSeats++;
      if (passenger.roomId == null && !passenger.lodgingOptOut) awaitingRoom++;
      const { summary } = passengerFinance(passenger, byPassenger.get(passenger.id));
      const outstanding = cents(summary.balance, { optional: true });
      balance += outstanding ?? 0;
      if (outstanding == null || outstanding > 0 || summary.needsReview) pendingPayments++;
    }
    return {
      trip, occupiedSeats, awaitingRoom, pendingPayments,
      totalCollected: money(totals.received), balance: money(balance), pendingExpenses: money(totals.pending),
    };
  });
}
