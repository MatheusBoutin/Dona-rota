import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import sequelize from '../src/config/database.js';
import Passenger from '../src/models/Passenger.js';
import { tripService, validateTrip } from '../src/services/tripService.js';
import { financeService } from '../src/services/financeService.js';
import { passengerService } from '../src/services/passengerService.js';
import { lodgingService } from '../src/services/lodgingService.js';

test('valida valores opcionais de ônibus e hotel independentemente da meta', () => {
  assert.deepEqual(validateTrip({ defaultBusAmount: '100.1', defaultHotelAmount: null, fundraisingGoal: 0 }),
    { defaultBusAmount: '100.10', defaultHotelAmount: null, fundraisingGoal: '0.00' });
  assert.throws(() => validateTrip({ defaultHotelAmount: '0.001' }), { code: 'VALIDATION_ERROR' });
  assert.throws(() => validateTrip({ defaultBusAmount: '0.00' }), { code: 'VALIDATION_ERROR' });
});

test('aplica padrões, revisa pagamentos e regulariza somente valores legados inequívocos', {
  skip: process.env.RUN_DB_INTEGRATION !== '1',
}, async () => {
  const trip = await tripService.create({ seatCapacity: 40, defaultBusAmount: '100.00', defaultHotelAmount: '80.00' });
  const id = trip.id;
  const create = (seat, name) => passengerService.create(id, seat, { name });
  const finance = person => financeService.overview(id, person.id);
  const terms = (person, category, amount, options = {}) => financeService.setTerms(id, person.id, {
    agreedAmount: amount, complimentary: false, ...options,
  }, category);
  const pay = (person, category, amount) => financeService.register(id, person.id, {
    amount, method: 'PIX', paidOn: '2026-12-03', idempotencyKey: randomUUID(),
  }, category);
  async function legacy(seat, amount, recordPayment = false) {
    const person = await create(seat, 'Legado ' + seat);
    await Passenger.update({ busAmount: null, hotelAmount: null, hotelRate: null, agreedAmount: amount,
      busUsesDefault: false, hotelUsesDefault: false }, { where: { id: person.id } });
    if (recordPayment) await pay(person, null, '20.00');
    return person;
  }
  try {
    const regular = await create(1, 'Tarifa padrão');
    const custom = await create(2, 'Personalizada');
    const half = await create(3, 'Meia tarifa');
    const noHotel = await create(4, 'Sem hotel');
    const free = await create(5, 'Cortesia integral');
    const exact = await legacy(6, '170.00');
    const divergent = await legacy(7, '171.00');
    const unclassified = await legacy(8, '170.00', true);
    assert.equal((await finance(regular)).summary.agreedAmount, '180.00');
    await terms(custom, 'bus', '75.00');
    await terms(half, 'hotel', '80.00', { rate: 'half' });
    await pay(half, 'hotel', '40.00');
    await lodgingService.updatePreferences(id, noHotel.id, { lodgingOptOut: true,
      confirmation: { roomId: null, agreedAmount: '80.00', totalPaid: '0.00' } });
    await terms(free, 'bus', null, { complimentary: true });
    await terms(free, 'hotel', null, { complimentary: true, rate: 'courtesy' });

    await tripService.update(id, { defaultBusAmount: '120.00', defaultHotelAmount: '100.00', defaultsMode: 'new' });
    const newest = await create(9, 'Novo padrão');
    assert.equal((await finance(newest)).summary.agreedAmount, '220.00');
    assert.equal((await finance(regular)).summary.agreedAmount, '180.00');
    const update = { defaultBusAmount: '110.00', defaultHotelAmount: '60.00', defaultsMode: 'existing' };
    let confirmation;
    await assert.rejects(tripService.update(id, update), error => {
      assert.equal(error.code, 'DEFAULTS_REVIEW_REQUIRED');
      assert.deepEqual(error.details.review.map(person => person.id), [half.id]);
      assert.ok(error.details.review[0].effects.some(effect => effect.half && effect.excess === '10.00'));
      confirmation = error.details.token;
      return true;
    });
    assert.equal((await tripService.get(id)).defaultHotelAmount, '100.00');
    await tripService.update(id, { ...update, defaultsConfirmation: confirmation });
    assert.equal((await finance(regular)).summary.agreedAmount, '170.00');
    assert.equal((await finance(custom)).summary.agreedAmount, '135.00');
    assert.equal((await finance(half)).hotel.agreedAmount, '30.00');
    assert.equal((await finance(half)).hotel.excess, '10.00');
    assert.equal((await finance(noHotel)).hotel.status, 'Não utilizará hotel');
    assert.equal((await finance(free)).summary.status, 'Cortesia');
    assert.equal((await finance(free)).summary.totalPaid, '0.00');
    assert.equal((await finance(exact)).legacyTermsPending, false);
    assert.equal((await finance(exact)).legacy.agreedAmount, '170.00');
    assert.equal((await finance(exact)).summary.agreedAmount, '170.00');
    assert.equal((await finance(divergent)).legacyTermsPending, true);
    assert.equal((await finance(unclassified)).summary.needsReview, true);
    assert.equal((await finance(unclassified)).legacy.totalPaid, '20.00');
    assert.equal((await finance(unclassified)).bus.agreedAmount, null);
    await terms(divergent, 'bus', '110.00');
    await terms(divergent, 'hotel', '60.00');
    assert.equal((await finance(divergent)).summary.agreedAmount, '170.00');
    assert.equal((await finance(divergent)).summary.needsReview, true);
    const review = { busAmount: '110.00', hotelAmount: '60.00', legacyAmount: '171.00',
      legacyCourtesy: false, hotelRate: 'full' };
    await assert.rejects(financeService.reviewLegacyTerms(id, divergent.id, { ...review, busAmount: '115.00' }),
      { code: 'LEGACY_REVIEW_CHANGED' });
    await financeService.reviewLegacyTerms(id, divergent.id, review);
    assert.equal((await finance(divergent)).summary.needsReview, false);
    assert.equal((await finance(divergent)).legacy.agreedAmount, '171.00');
  } finally {
    await sequelize.close();
  }
});
