import Trip from '../models/Trip.js';
import Passenger from '../models/Passenger.js';
import sequelize from '../config/database.js';
import { generateLayout } from './layoutService.js';

export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    Object.assign(this, { status, code, details });
  }
}

const fields = ['destination', 'travelDate', 'seatCapacity', 'fundraisingGoal', 'defaultPassengerAmount', 'busType', 'lowerDeckSeats', 'upperDeckSeats'];
export function validateTrip(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new AppError(400, 'VALIDATION_ERROR', 'Informe os dados da viagem.');
  const errors = {};
  const data = {};
  for (const key of Object.keys(input)) if (!fields.includes(key)) errors[key] = 'Campo desconhecido.';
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
    } else if (key === 'busType') {
      if (!['single', 'double', 'unknown'].includes(value)) errors[key] = 'Escolha um tipo de ônibus válido.';
      else data[key] = value;
    } else if (key === 'lowerDeckSeats' || key === 'upperDeckSeats') {
      if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > 68) errors[key] = 'Informe uma quantidade inteira de poltronas.';
      else data[key] = value;
    } else if (key === 'fundraisingGoal' || key === 'defaultPassengerAmount') {
      const amount = String(value);
      if ((typeof value !== 'number' && typeof value !== 'string') || !/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/.test(amount) || Number(amount) > 9999999999.99) errors[key] = 'Informe um valor não negativo com até duas casas decimais.';
      else if (key === 'defaultPassengerAmount' && /^0(?:\.0{1,2})?$/.test(amount)) errors[key] = 'Informe um valor maior que zero.';
      else { const [whole, fraction = ''] = amount.split('.'); data[key] = `${whole}.${fraction.padEnd(2, '0')}`; }
    }
  }
  if (data.busType === 'double' && data.seatCapacity != null && data.lowerDeckSeats != null && data.upperDeckSeats != null && data.lowerDeckSeats + data.upperDeckSeats !== data.seatCapacity) errors.deckSeats = 'A soma dos pisos deve ser igual à capacidade total.';
  if (data.busType && data.busType !== 'double' && (data.lowerDeckSeats != null || data.upperDeckSeats != null)) errors.deckSeats = 'Quantidade por piso disponível somente para ônibus de dois andares.';
  if (Object.keys(errors).length) throw new AppError(400, 'VALIDATION_ERROR', 'Confira os campos informados.', errors);
  return data;
}

function validId(id) {
  if (!/^[1-9]\d*$/.test(String(id))) throw new AppError(400, 'INVALID_ID', 'Identificador inválido.');
  return id;
}

async function find(id) {
  const trip = await Trip.findByPk(validId(id));
  if (!trip) throw new AppError(404, 'TRIP_NOT_FOUND', 'Viagem não encontrada.');
  return trip;
}

export const tripService = {
  create: (body) => {
    const data = validateTrip(body);
    if (data.busType === 'double' && data.seatCapacity != null) {
      data.lowerDeckSeats = Math.ceil(data.seatCapacity / 2);
      data.upperDeckSeats = Math.floor(data.seatCapacity / 2);
    }
    return Trip.create(data);
  },
  list: () => Trip.findAll({ order: [['createdAt', 'DESC'], ['id', 'DESC']] }),
  get: find,
  async update(id, body) {
    const data = validateTrip(body);
    const changesBus = ['seatCapacity', 'busType', 'lowerDeckSeats', 'upperDeckSeats'].some(key => Object.hasOwn(data, key));
    if (!changesBus) { const trip = await find(id); return trip.update(data); }
    return sequelize.transaction(async transaction => {
      const trip = await Trip.findByPk(validId(id), { transaction, lock: transaction.LOCK.UPDATE });
      if (!trip) throw new AppError(404, 'TRIP_NOT_FOUND', 'Viagem não encontrada.');
      const next = { seatCapacity: trip.seatCapacity, busType: trip.busType, lowerDeckSeats: trip.lowerDeckSeats, upperDeckSeats: trip.upperDeckSeats, ...data };
      if (next.busType === 'double' && next.seatCapacity != null && (next.busType !== trip.busType || next.seatCapacity !== trip.seatCapacity || next.lowerDeckSeats == null || next.upperDeckSeats == null)) {
        next.lowerDeckSeats = Math.ceil(next.seatCapacity / 2);
        next.upperDeckSeats = Math.floor(next.seatCapacity / 2);
        data.lowerDeckSeats = next.lowerDeckSeats;
        data.upperDeckSeats = next.upperDeckSeats;
      }
      if (next.busType !== 'double') { next.lowerDeckSeats = null; next.upperDeckSeats = null; data.lowerDeckSeats = null; data.upperDeckSeats = null; }
      if (next.busType === 'double' && next.seatCapacity != null && (!Number.isSafeInteger(next.lowerDeckSeats) || !Number.isSafeInteger(next.upperDeckSeats) || next.lowerDeckSeats + next.upperDeckSeats !== next.seatCapacity)) throw new AppError(400, 'VALIDATION_ERROR', 'A soma das poltronas dos pisos deve corresponder à capacidade total.');
      const highest = await Passenger.max('seatNumber', { where: { tripId: trip.id }, transaction });
      if (highest && (!next.seatCapacity || next.seatCapacity < highest)) throw new AppError(409, 'CAPACITY_IN_USE', `Há passageiro no assento ${highest}. Mova ou remova esse passageiro antes de reduzir a capacidade.`);
      const [stateRows] = await sequelize.query('SELECT MAX("seatNumber") AS highest FROM "SeatStates" WHERE "tripId" = :tripId', { replacements: { tripId: trip.id }, transaction });
      if (stateRows[0]?.highest && (!next.seatCapacity || next.seatCapacity < Number(stateRows[0].highest))) throw new AppError(409, 'CAPACITY_IN_USE', 'Libere as poltronas reservadas ou bloqueadas antes de reduzir a capacidade.');
      const [layouts] = await sequelize.query('SELECT layout FROM "TripBusLayouts" WHERE "tripId" = :tripId', { replacements: { tripId: trip.id }, transaction });
      const configChanged = next.seatCapacity !== trip.seatCapacity || (next.busType !== trip.busType && !(trip.busType == null && next.busType === 'unknown')) || next.lowerDeckSeats !== trip.lowerDeckSeats || next.upperDeckSeats !== trip.upperDeckSeats;
      if (layouts.length && configChanged) {
        if (!next.seatCapacity) throw new AppError(409, 'CAPACITY_IN_USE', 'Mantenha uma capacidade para o mapa existente.');
        const layout = generateLayout(next.seatCapacity, next.busType === 'double' ? 2 : 1, next.busType === 'double' ? [next.lowerDeckSeats, next.upperDeckSeats] : null);
        await sequelize.query('UPDATE "TripBusLayouts" SET layout = CAST(:layout AS jsonb), "updatedAt" = NOW() WHERE "tripId" = :tripId', { replacements: { tripId: trip.id, layout: JSON.stringify(layout) }, transaction });
      }
      return trip.update(data, { transaction });
    });
  },
  async remove(id) {
    return sequelize.transaction(async transaction => {
      const trip = await Trip.findByPk(validId(id), { transaction, lock: transaction.LOCK.UPDATE });
      if (!trip) throw new AppError(404, 'TRIP_NOT_FOUND', 'Viagem não encontrada.');
      const [rows] = await sequelize.query('SELECT 1 FROM "Payments" p JOIN "Passengers" passenger ON passenger.id = p."passengerId" WHERE passenger."tripId" = :tripId AND p."canceledAt" IS NULL LIMIT 1', { replacements: { tripId: trip.id }, transaction });
      if (rows.length) throw new AppError(409, 'ACTIVE_PAYMENTS', 'Cancele os pagamentos ativos antes de excluir a viagem.');
      await trip.destroy({ transaction });
    });
  },
};
