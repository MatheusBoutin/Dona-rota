import sequelize from '../config/database.js';
import Trip from '../models/Trip.js';
import Passenger from '../models/Passenger.js';
import Attachment from '../models/PassengerAttachment.js';
import Payment from '../models/Payment.js';
import { AppError, requireOpenTrip } from './tripService.js';
import { contactFields, documentFields, validatePassenger, findPerson, createPerson, updatePerson, withPerson, personInclude, hasTripIdentity } from './personService.js';
export { validatePassenger };

const id = value => { if (!/^[1-9]\d*$/.test(String(value))) throw new AppError(400, 'INVALID_ID', 'Identificador inválido.'); return Number(value); };
const fail = (code, message, status = 400) => { throw new AppError(status, code, message); };
async function tripOf(tripId, transaction) {
  const trip = await Trip.findByPk(id(tripId), { transaction });
  if (!trip) fail('TRIP_NOT_FOUND', 'Viagem não encontrada.', 404);
  return trip;
}
async function passengerOf(tripId, passengerId, transaction) {
  const passenger = await Passenger.findOne({ where: { id: id(passengerId), tripId: id(tripId) }, include: personInclude(contactFields), transaction });
  if (!passenger) fail('PASSENGER_NOT_FOUND', 'Passageiro não encontrado.', 404);
  return passenger;
}
function seat(value, capacity) {
  if (!Number.isSafeInteger(Number(value)) || !/^[1-9]\d*$/.test(String(value))) fail('INVALID_SEAT', 'Escolha uma poltrona válida desta viagem.');
  if (Number(value) > capacity) fail('INVALID_SEAT', 'Esta poltrona não existe na viagem.');
  return Number(value);
}
async function seatState(tripId, number, transaction) {
  const [rows] = await sequelize.query('SELECT status FROM "SeatStates" WHERE "tripId" = :tripId AND "seatNumber" = :number', { replacements: { tripId, number }, transaction });
  return rows[0]?.status || 'free';
}
async function requireAvailable(tripId, number, transaction) {
  const state = await seatState(tripId, number, transaction);
  if (state === 'blocked') fail('SEAT_BLOCKED', 'Esta poltrona está bloqueada.', 409);
  if (state === 'reserved') fail('SEAT_RESERVED', 'Esta poltrona está reservada. Libere-a antes de alocar um passageiro.', 409);
}
async function lockTrip(tripId, transaction) {
  const trip = await tripOf(tripId, transaction);
  await trip.reload({ transaction, lock: transaction.LOCK.UPDATE });
  requireOpenTrip(trip);
  return trip;
}
async function recordMove(tripId, passengerId, otherPassengerId, fromSeat, toSeat, transaction) {
  const [rows] = await sequelize.query('INSERT INTO "PassengerMoves" ("tripId", "passengerId", "otherPassengerId", "fromSeat", "toSeat", "createdAt") VALUES (:tripId, :passengerId, :otherPassengerId, :fromSeat, :toSeat, NOW()) RETURNING id', { replacements: { tripId, passengerId, otherPassengerId, fromSeat, toSeat }, transaction });
  return rows[0]?.id;
}
async function physicalSeat(tripId, number, capacity, transaction) {
  const [rows] = await sequelize.query('SELECT layout FROM "TripBusLayouts" WHERE "tripId" = :tripId', { replacements: { tripId }, transaction });
  if (rows.length ? !rows[0].layout.items.some(item => item.type === 'seat' && item.number === number) : number > capacity) fail('INVALID_SEAT', 'Esta poltrona não existe no layout da viagem.');
}
async function summary(passenger, transaction, person) {
  const attachments = await Attachment.findAll({ attributes: ['id', 'passengerId', 'filename', 'mimeType', 'createdAt'], where: { passengerId: passenger.id }, order: [['id', 'ASC']], transaction });
  const { cpf, rg, birthDate, roomId, lodgingOptOut, lodgingNotes, ...data } = withPerson(passenger);
  return { ...data, ...(person ? Object.fromEntries(contactFields.map(field => [field, person[field]])) : {}), attachments };
}
export const passengerService = {
  async documents(tripId, passengerId) {
    const passenger = await passengerOf(tripId, passengerId);
    const person = await findPerson(passenger.personId);
    return Object.fromEntries(documentFields.map(field => [field, person[field]]));
  },
  async list(tripId) {
    await tripOf(tripId);
    const passengers = await Passenger.findAll({ where: { tripId: id(tripId) }, include: personInclude(contactFields), order: [['seatNumber', 'ASC']] });
    return Promise.all(passengers.map(p => summary(p)));
  },
  async states(tripId) {
    await tripOf(tripId);
    const [rows] = await sequelize.query('SELECT "seatNumber", status FROM "SeatStates" WHERE "tripId" = :tripId', { replacements: { tripId: id(tripId) } });
    return rows;
  },
  async setState(tripId, numberInput, status) {
    if (!['free', 'reserved', 'blocked'].includes(status)) fail('INVALID_STATE', 'Escolha livre, reservada ou bloqueada.');
    return sequelize.transaction(async transaction => {
      const trip = await lockTrip(tripId, transaction);
      const number = seat(numberInput, trip.seatCapacity);
      await physicalSeat(trip.id, number, trip.seatCapacity, transaction);
      if (status !== 'free' && await Passenger.findOne({ where: { tripId: trip.id, seatNumber: number }, transaction })) fail('SEAT_OCCUPIED', 'Libere a poltrona antes de reservar ou bloquear.', 409);
      const replacements = { tripId: trip.id, number, status };
      if (status === 'free') {
        await sequelize.query('DELETE FROM "SeatStates" WHERE "tripId" = :tripId AND "seatNumber" = :number', { replacements, transaction });
      } else {
        await sequelize.query(`
          INSERT INTO "SeatStates" ("tripId", "seatNumber", status, "updatedAt")
          VALUES (:tripId, :number, :status, NOW())
          ON CONFLICT ("tripId", "seatNumber") DO UPDATE SET status = EXCLUDED.status, "updatedAt" = NOW()
          WHERE "SeatStates".status IS DISTINCT FROM EXCLUDED.status
        `, { replacements, transaction });
      }
      return { seatNumber: number, status };
    });
  },
  async create(tripId, seatNumber, body) {
    return sequelize.transaction(async transaction => {
      const trip = await lockTrip(tripId, transaction);
      if (!trip.seatCapacity) fail('CAPACITY_REQUIRED', 'Defina a capacidade da viagem antes de cadastrar passageiros.');
      const number = seat(seatNumber, trip.seatCapacity);
      await physicalSeat(trip.id, number, trip.seatCapacity, transaction);
      await requireAvailable(trip.id, number, transaction);
      const occupied = await Passenger.findOne({ where: { tripId: trip.id, seatNumber: number }, transaction });
      if (occupied) fail('SEAT_OCCUPIED', 'Este assento já está ocupado.', 409);
      const linking = Object.hasOwn(body ?? {}, 'personId');
      if (linking && Object.keys(body).length !== 1) fail('VALIDATION_ERROR', 'Selecione um cadastro existente.');
      const identity = linking ? await findPerson(body.personId, transaction, true) : validatePassenger(body);
      if (await hasTripIdentity(trip.id, identity, transaction)) fail('PERSON_ALREADY_IN_TRIP', 'Este passageiro já está vinculado à viagem.', 409);
      const person = linking ? identity : await createPerson(identity, transaction);
      const where = { tripId: trip.id, personId: person.id };
      if (linking && await Passenger.findOne({ where, transaction })) {
        fail('PERSON_ALREADY_IN_TRIP', 'Este passageiro já está vinculado à viagem.', 409);
      }
      const previous = linking && await Passenger.findOne({ where, paranoid: false, order: [['id', 'DESC']], transaction });
      if (previous) {
        await previous.update({ seatNumber: number }, { transaction });
        await previous.restore({ transaction });
        return summary(previous, transaction, person);
      }
      // Retain the existing participation columns as legacy snapshots.
      const personal = Object.fromEntries([...contactFields, ...documentFields].map(field => [field, person[field]]));
      const passenger = await Passenger.create({
        ...where, seatNumber: number, ...personal,
        busAmount: trip.defaultBusAmount, hotelAmount: trip.defaultHotelAmount,
        busUsesDefault: true, hotelUsesDefault: true, hotelRate: 'full',
      }, { transaction });
      return summary(passenger, transaction, person);
    });
  },
  async update(tripId, passengerId, body) {
    return sequelize.transaction(async transaction => {
      await lockTrip(tripId, transaction);
      const passenger = await passengerOf(tripId, passengerId, transaction);
      const person = await updatePerson(passenger.personId, body, transaction);
      return summary(passenger, transaction, person);
    });
  },
  async remove(tripId, passengerId) {
    return sequelize.transaction(async transaction => {
      await lockTrip(tripId, transaction);
      const passenger = await passengerOf(tripId, passengerId, transaction);
      await passenger.reload({ transaction, lock: transaction.LOCK.UPDATE });
      if (await Payment.count({ where: { passengerId: passenger.id, canceledAt: null }, transaction })) fail('ACTIVE_PAYMENTS', 'Cancele os pagamentos ativos antes de excluir o passageiro.', 409);
      if (passenger.roomId != null) await passenger.update({ roomId: null }, { transaction });
      await passenger.destroy({ transaction });
    });
  },
  async move(tripId, passengerId, target, expectedOccupantId) {
    return sequelize.transaction(async transaction => {
      const trip = await lockTrip(tripId, transaction);
      const destination = seat(target, trip.seatCapacity);
      await physicalSeat(trip.id, destination, trip.seatCapacity, transaction);
      await requireAvailable(trip.id, destination, transaction);
      const source = await passengerOf(tripId, passengerId, transaction);
      if (source.seatNumber === destination) return summary(source, transaction);
      const originalSeat = source.seatNumber;
      const other = await Passenger.findOne({ where: { tripId: trip.id, seatNumber: destination }, transaction });
      if (expectedOccupantId !== undefined && (other?.id ?? null) !== (expectedOccupantId == null ? null : id(expectedOccupantId))) fail('MOVE_CONFLICT', 'A ocupação da poltrona mudou. Atualize o mapa e tente novamente.', 409);
      if (other) {
        const highest = await Passenger.max('seatNumber', { where: { tripId: trip.id }, transaction });
        await source.update({ seatNumber: Math.max(highest || 0, trip.seatCapacity) + 1 }, { transaction });
        await other.update({ seatNumber: originalSeat }, { transaction });
        await source.update({ seatNumber: destination }, { transaction });
      } else await source.update({ seatNumber: destination }, { transaction });
      const moveId = await recordMove(trip.id, source.id, other?.id ?? null, originalSeat, destination, transaction);
      return { ...await summary(source, transaction), moveId };
    });
  },
  async undo(tripId, moveId) {
    return sequelize.transaction(async transaction => {
      const trip = await lockTrip(tripId, transaction);
      const [rows] = await sequelize.query('SELECT * FROM "PassengerMoves" WHERE "tripId" = :tripId ORDER BY id DESC LIMIT 1', { replacements: { tripId: trip.id }, transaction });
      if (!rows.length) fail('NO_MOVE', 'Não há movimentação para desfazer.', 409);
      const move = rows[0];
      if (move.id !== id(moveId)) fail('MOVE_CONFLICT', 'Outra movimentação ocorreu depois desta. Não é possível desfazer.', 409);
      const source = await passengerOf(trip.id, move.passengerId, transaction);
      const other = move.otherPassengerId == null ? null : await passengerOf(trip.id, move.otherPassengerId, transaction);
      if (move.fromSeat == null || move.toSeat == null || source.seatNumber !== move.toSeat || (other && other.seatNumber !== move.fromSeat)) fail('MOVE_CONFLICT', 'As poltronas mudaram desde a movimentação. Não é possível desfazer.', 409);
      await requireAvailable(trip.id, move.fromSeat, transaction);
      if (other) {
        const highest = await Passenger.max('seatNumber', { where: { tripId: trip.id }, transaction });
        await source.update({ seatNumber: Math.max(highest || 0, trip.seatCapacity) + 1 }, { transaction });
        await other.update({ seatNumber: move.toSeat }, { transaction });
      } else if (await Passenger.findOne({ where: { tripId: trip.id, seatNumber: move.fromSeat }, transaction })) fail('MOVE_CONFLICT', 'A poltrona original está ocupada. Não é possível desfazer.', 409);
      await source.update({ seatNumber: move.fromSeat }, { transaction });
      await sequelize.query('DELETE FROM "PassengerMoves" WHERE id = :id', { replacements: { id: move.id }, transaction });
      return summary(source, transaction);
    });
  },
  async addAttachment(tripId, passengerId, file) {
    const passenger = await passengerOf(tripId, passengerId);
    if (!file || !['image/jpeg', 'image/png', 'image/webp'].includes(file.mimeType) || typeof file.data !== 'string') fail('INVALID_ATTACHMENT', 'Escolha uma foto JPG, PNG ou WebP.');
    const content = Buffer.from(file.data, 'base64');
    if (!content.length || content.length > 5 * 1024 * 1024 || content.toString('base64').replace(/=+$/, '') !== file.data.replace(/=+$/, '')) fail('INVALID_ATTACHMENT', 'A foto deve ter até 5 MB.');
    const signatures = { 'image/jpeg': content.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])), 'image/png': content.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), 'image/webp': content.toString('ascii', 0, 4) === 'RIFF' && content.toString('ascii', 8, 12) === 'WEBP' };
    if (!signatures[file.mimeType]) fail('INVALID_ATTACHMENT', 'O arquivo não corresponde ao tipo de foto informado.');
    const filename = String(file.filename || 'Documento').slice(0, 255);
    const attachment = await Attachment.create({ passengerId: passenger.id, filename, mimeType: file.mimeType, content });
    return { id: attachment.id, passengerId: passenger.id, filename, mimeType: file.mimeType };
  },
  async attachment(tripId, passengerId, attachmentId) {
    const passenger = await passengerOf(tripId, passengerId);
    const attachment = await Attachment.findOne({ where: { id: id(attachmentId), passengerId: passenger.id } });
    if (!attachment) fail('ATTACHMENT_NOT_FOUND', 'Foto não encontrada.', 404);
    return attachment;
  },
  async removeAttachment(tripId, passengerId, attachmentId) { const attachment = await this.attachment(tripId, passengerId, attachmentId); await attachment.destroy(); },
};
