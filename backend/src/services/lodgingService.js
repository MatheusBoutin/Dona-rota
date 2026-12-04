import { Transaction } from 'sequelize';
import sequelize from '../config/database.js';
import Passenger from '../models/Passenger.js';
import Room from '../models/Room.js';
import Trip from '../models/Trip.js';
import { AppError, requireOpenTrip } from './tripService.js';
import { loadCategoryFinance } from './financeService.js';
import { personInclude, withPerson } from './personService.js';

const fail = (status, code, message) => { throw new AppError(status, code, message); };
const invalid = message => fail(400, 'INVALID_LODGING', message);
const conflict = message => fail(409, 'LODGING_CONFLICT', message);
const roomFields = { label: 100, number: 30, floor: 30, notes: 800 };

function id(value) {
  const number = Number(value);
  if (!/^[1-9]\d*$/.test(String(value)) || !Number.isInteger(number) || number > 2147483647) invalid('Identificador inválido.');
  return number;
}

function inputFields(input, allowed) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !allowed.includes(key))) {
    invalid('Confira os dados informados.');
  }
}

function optionalText(value, limit) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || value.includes('\0') || value.trim().length > limit) invalid('Informe um texto de até ' + limit + ' caracteres.');
  return value.trim() || null;
}

export function validateRoom(input) {
  inputFields(input, ['capacity', ...Object.keys(roomFields)]);
  if (!Number.isInteger(input.capacity) || input.capacity < 1 || input.capacity > 100) invalid('Informe uma capacidade de 1 a 100 vagas.');
  return {
    capacity: input.capacity,
    ...Object.fromEntries(Object.entries(roomFields)
      .filter(([key]) => key !== 'label' || Object.hasOwn(input, key))
      .map(([key, limit]) => [key, optionalText(input[key], limit)])),
  };
}

async function findTrip(tripId, transaction, lock = false) {
  const trip = await Trip.findByPk(id(tripId), { transaction, ...(lock ? { lock: transaction.LOCK.UPDATE } : {}) });
  if (!trip) fail(404, 'TRIP_NOT_FOUND', 'Viagem não encontrada.');
  return trip;
}

async function findRoom(tripId, roomId, transaction) {
  const room = await Room.findOne({ where: { id: id(roomId), tripId }, transaction });
  if (!room) fail(404, 'ROOM_NOT_FOUND', 'Quarto não encontrado nesta viagem.');
  return room;
}

async function findPassenger(tripId, passengerId, transaction) {
  const passenger = await Passenger.findOne({ where: { id: id(passengerId), tripId }, transaction });
  if (!passenger) fail(404, 'PASSENGER_NOT_FOUND', 'Passageiro não encontrado nesta viagem.');
  return passenger;
}

export async function readLodging(tripId, transaction, includeNotes = true) {
  const rooms = await Room.findAll({
    attributes: ['id', 'label', 'number', 'floor', 'capacity', 'notes'], where: { tripId }, order: [['id', 'ASC']], transaction, raw: true,
  });
  const passengers = await Passenger.findAll({
    attributes: ['id', 'seatNumber', 'roomId', 'lodgingOptOut', ...(includeNotes ? ['lodgingNotes'] : [])],
    include: personInclude(['name']), where: { tripId }, order: [['seatNumber', 'ASC']], transaction,
  });
  return { rooms, passengers: passengers.map(withPerson) };
}

async function snapshot(trip, transaction) {
  return {
    trip: { id: trip.id, destination: trip.destination, travelDate: trip.travelDate, closedAt: trip.closedAt },
    ...await readLodging(trip.id, transaction),
  };
}

// All room mutations and passenger deletion use the same trip lock.
function mutate(tripId, update) {
  return sequelize.transaction(async transaction => {
    const trip = await findTrip(tripId, transaction, true);
    requireOpenTrip(trip);
    await update(trip.id, transaction);
    return snapshot(trip, transaction);
  });
}

const occupancy = (tripId, roomId, transaction) => Passenger.count({ where: { tripId, roomId }, transaction });

export const lodgingService = {
  get(tripId) {
    return sequelize.transaction({ isolationLevel: Transaction.ISOLATION_LEVELS.REPEATABLE_READ }, async transaction => {
      return snapshot(await findTrip(tripId, transaction), transaction);
    });
  },
  saveRoom(tripId, roomId, input) {
    const data = validateRoom(input);
    return mutate(tripId, async (tripId, transaction) => {
      if (roomId == null) {
        await Room.create({ tripId, ...data }, { transaction });
        return;
      }
      const room = await findRoom(tripId, roomId, transaction);
      if (await occupancy(tripId, room.id, transaction) > data.capacity) conflict('A capacidade deve comportar os hóspedes atuais.');
      await room.update(data, { transaction });
    });
  },
  deleteRoom(tripId, roomId) {
    return mutate(tripId, async (tripId, transaction) => {
      const room = await findRoom(tripId, roomId, transaction);
      if (await occupancy(tripId, room.id, transaction)) conflict('Realoque os hóspedes antes de excluir o quarto.');
      await room.destroy({ transaction });
    });
  },
  updatePreferences(tripId, passengerId, input) {
    inputFields(input, ['lodgingNotes', 'lodgingOptOut', 'confirmation']);
    const data = {};
    if (Object.hasOwn(input, 'lodgingNotes')) data.lodgingNotes = optionalText(input.lodgingNotes, 800);
    if (Object.hasOwn(input, 'lodgingOptOut')) {
      if (typeof input.lodgingOptOut !== 'boolean') invalid('Informe se o passageiro usará hospedagem.');
      data.lodgingOptOut = input.lodgingOptOut;
    }
    const confirmation = input.confirmation;
    if (confirmation !== undefined) {
      if (data.lodgingOptOut === undefined) invalid('Confirmação inválida para essa ação.');
      inputFields(confirmation, ['roomId', 'agreedAmount', 'totalPaid']);
    }
    return mutate(tripId, async (tripId, transaction) => {
      const passenger = await findPassenger(tripId, passengerId, transaction);
      if (data.lodgingOptOut !== undefined && data.lodgingOptOut !== passenger.lodgingOptOut) {
        const hotel = await loadCategoryFinance(passenger, transaction, 'hotel');
        if (confirmation) {
          if (confirmation.roomId !== passenger.roomId || confirmation.agreedAmount !== hotel.agreedAmount || confirmation.totalPaid !== hotel.totalPaid) {
            conflict('O quarto ou os valores de hotel mudaram. Abra a ação novamente para conferir.');
          }
        } else if (hotel.totalPaid !== '0.00' ||
          (data.lodgingOptOut ? passenger.roomId != null || hotel.agreedAmount != null : hotel.referenceAmount != null)) {
          conflict('Confirme a liberação da vaga ou o ajuste dos valores de hotel.');
        }
        if (data.lodgingOptOut) data.roomId = null;
      }
      await passenger.update(data, { transaction });
    });
  },
  move(tripId, passengerId, input) {
    inputFields(input, ['roomId', 'fromRoomId', 'swapPassengerId']);
    const nullableId = value => value === null ? null : id(value);
    const fromRoomId = nullableId(input.fromRoomId);
    const roomId = nullableId(input.roomId);
    const swapId = nullableId(input.swapPassengerId ?? null);
    if (swapId != null && (fromRoomId == null || roomId == null || fromRoomId === roomId)) invalid('A troca precisa envolver dois quartos.');
    return mutate(tripId, async (tripId, transaction) => {
      const passenger = await findPassenger(tripId, passengerId, transaction);
      if (passenger.roomId !== fromRoomId) conflict('A hospedagem mudou. Atualize a tela e tente novamente.');
      if (roomId === fromRoomId) return;
      if (roomId != null) {
        if (passenger.lodgingOptOut) conflict('O passageiro está marcado como não utilizará hotel.');
        const room = await findRoom(tripId, roomId, transaction);
        if (swapId != null) {
          const other = await findPassenger(tripId, swapId, transaction);
          if (other.roomId !== roomId || other.lodgingOptOut) conflict('O hóspede selecionado não está mais neste quarto.');
          await other.update({ roomId: fromRoomId }, { transaction });
        } else if (await occupancy(tripId, roomId, transaction) >= room.capacity) {
          conflict('O quarto está lotado.');
        }
      }
      await passenger.update({ roomId }, { transaction });
    });
  },
};
