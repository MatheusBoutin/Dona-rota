import Trip from '../models/Trip.js';
import Passenger from '../models/Passenger.js';
import sequelize from '../config/database.js';
import { generateLayout } from './layoutService.js';
import { defaultFields, updatePassengerDefaults } from './tripDefaults.js';

export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    Object.assign(this, { status, code, details });
  }
}

export function requireOpenTrip(trip) {
  if (trip.closedAt) throw new AppError(409, 'TRIP_CLOSED', 'A viagem está encerrada. Reabra a viagem para alterar seus dados.');
}

const fields = ['destination', 'travelDate', 'seatCapacity', 'fundraisingGoal', 'defaultPassengerAmount', ...defaultFields];
const legacyFields = new Set(['busType', 'lowerDeckSeats', 'upperDeckSeats']);
export function validateTrip(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new AppError(400, 'VALIDATION_ERROR', 'Informe os dados da viagem.');
  const errors = {};
  const data = {};
  for (const key of Object.keys(input)) if (!fields.includes(key) && !legacyFields.has(key)) errors[key] = 'Campo desconhecido.';
  for (const key of fields) {
    if (!(key in input)) continue;
    const value = input[key];
    if (value === null || value === '') { data[key] = null; continue; }
    if (key === 'destination') {
      if (typeof value !== 'string' || !value.trim() || value.trim().length > 255) errors[key] = 'Informe um destino com até 255 caracteres.';
      else data[key] = value.trim();
    } else if (key === 'travelDate') {
      if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`)) || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value) errors[key] = 'Informe uma data válida.';
      else data[key] = value;
    } else if (key === 'seatCapacity') {
      if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 40 || value > 68) errors[key] = 'Informe entre 40 e 68 poltronas.';
      else data[key] = value;
    } else {
      const amount = String(value);
      if ((typeof value !== 'number' && typeof value !== 'string') || !/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/.test(amount) || Number(amount) > 9999999999.99) errors[key] = 'Informe um valor não negativo com até duas casas decimais.';
      else if (key !== 'fundraisingGoal' && /^0(?:\.0{1,2})?$/.test(amount)) errors[key] = 'Informe um valor maior que zero.';
      else { const [whole, fraction = ''] = amount.split('.'); data[key] = `${whole}.${fraction.padEnd(2, '0')}`; }
    }
  }
  if (Object.keys(errors).length) throw new AppError(400, 'VALIDATION_ERROR', 'Confira os campos informados.', errors);
  return data;
}

function validId(id) {
  if (!/^[1-9]\d*$/.test(String(id))) throw new AppError(400, 'INVALID_ID', 'Identificador inválido.');
  return id;
}

async function find(id, options) {
  const trip = await Trip.findByPk(validId(id), options);
  if (!trip) throw new AppError(404, 'TRIP_NOT_FOUND', 'Viagem não encontrada.');
  return trip;
}

export const tripService = {
  create: body => Trip.create(validateTrip(body)),
  list: () => Trip.findAll({ order: [['createdAt', 'DESC'], ['id', 'DESC']] }),
  get: find,
  async setClosure(id, body) {
    const { closed, confirmed } = body ?? {};
    if (typeof closed !== 'boolean' || confirmed !== true) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Confirme a alteração da situação da viagem.');
    }
    return sequelize.transaction(async transaction => {
      const trip = await find(id, { transaction, lock: transaction.LOCK.UPDATE });
      if (Boolean(trip.closedAt) === closed) return trip;
      return trip.update({ closedAt: closed ? new Date() : null }, { transaction });
    });
  },
  async update(id, body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) validateTrip(body);
    const { defaultsMode = 'new', defaultsConfirmation, ...input } = body;
    const data = validateTrip(input);
    if (!['new', 'existing', 'safe'].includes(defaultsMode) ||
        (defaultsConfirmation !== undefined && (defaultsMode !== 'existing' || !/^[a-f0-9]{64}$/.test(String(defaultsConfirmation))))) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Confira a aplicação dos valores padrão.');
    }
    if (defaultsMode === 'new' && !Object.hasOwn(data, 'seatCapacity') && !defaultFields.some(field => Object.hasOwn(data, field))) {
      const trip = await find(id);
      requireOpenTrip(trip);
      return trip.update(data);
    }
    return sequelize.transaction(async transaction => {
      const trip = await Trip.findByPk(validId(id), { transaction, lock: transaction.LOCK.UPDATE });
      if (!trip) throw new AppError(404, 'TRIP_NOT_FOUND', 'Viagem não encontrada.');
      requireOpenTrip(trip);
      if (defaultsMode !== 'new') {
        const defaults = Object.fromEntries(defaultFields.map(field => [field, Object.hasOwn(data, field) ? data[field] : trip[field]]));
        await updatePassengerDefaults(trip, defaults, defaultsMode, defaultsConfirmation, transaction);
      }
      const { seatCapacity } = data;
      if (seatCapacity === undefined || seatCapacity === trip.seatCapacity) return trip.update(data, { transaction });
      const highest = await Passenger.max('seatNumber', { where: { tripId: trip.id }, transaction });
      if (highest && (!seatCapacity || seatCapacity < highest)) throw new AppError(409, 'CAPACITY_IN_USE', `Há passageiro no assento ${highest}. Mova ou remova esse passageiro antes de reduzir a capacidade.`);
      const [stateRows] = await sequelize.query('SELECT MAX("seatNumber") AS highest FROM "SeatStates" WHERE "tripId" = :tripId', { replacements: { tripId: trip.id }, transaction });
      if (stateRows[0]?.highest && (!seatCapacity || seatCapacity < Number(stateRows[0].highest))) throw new AppError(409, 'CAPACITY_IN_USE', 'Libere as poltronas reservadas ou bloqueadas antes de reduzir a capacidade.');
      const [layouts] = await sequelize.query('SELECT layout FROM "TripBusLayouts" WHERE "tripId" = :tripId', { replacements: { tripId: trip.id }, transaction });
      if (layouts.length) {
        if (!seatCapacity) throw new AppError(409, 'CAPACITY_IN_USE', 'Mantenha uma capacidade para o mapa existente.');
        const layout = generateLayout(seatCapacity);
        await sequelize.query('UPDATE "TripBusLayouts" SET layout = CAST(:layout AS jsonb), "updatedAt" = NOW() WHERE "tripId" = :tripId', { replacements: { tripId: trip.id, layout: JSON.stringify(layout) }, transaction });
      }
      return trip.update(data, { transaction });
    });
  },
  async remove(id) {
    return sequelize.transaction(async transaction => {
      const trip = await Trip.findByPk(validId(id), { transaction, lock: transaction.LOCK.UPDATE });
      if (!trip) throw new AppError(404, 'TRIP_NOT_FOUND', 'Viagem não encontrada.');
      requireOpenTrip(trip);
      const [rows] = await sequelize.query('SELECT 1 FROM "Payments" p JOIN "Passengers" passenger ON passenger.id = p."passengerId" WHERE passenger."tripId" = :tripId AND p."canceledAt" IS NULL LIMIT 1', { replacements: { tripId: trip.id }, transaction });
      if (rows.length) throw new AppError(409, 'ACTIVE_PAYMENTS', 'Cancele os pagamentos ativos antes de excluir a viagem.');
      await trip.destroy({ transaction });
    });
  },
};
