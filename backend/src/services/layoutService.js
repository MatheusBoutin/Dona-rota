import sequelize from '../config/database.js';
import { QueryTypes } from 'sequelize';
import { AppError } from './tripService.js';
import Trip from '../models/Trip.js';
import Passenger from '../models/Passenger.js';

const structures = new Set(['aisle', 'stairs', 'toilet', 'fridge', 'driver', 'driverBed', 'luggage', 'entrance', 'empty']);
const bad = message => { throw new AppError(400, 'INVALID_LAYOUT', message); };
export function doubleDecker64() {
  const items = [
    { type: 'driver', floor: 0, x: 0, y: 0 }, { type: 'driverBed', floor: 0, x: 4, y: 0 },
    { type: 'luggage', floor: 0, x: 0, y: 1 }, { type: 'stairs', floor: 0, x: 4, y: 1 },
    { type: 'toilet', floor: 0, x: 0, y: 2 }, { type: 'entrance', floor: 0, x: 4, y: 2 },
    { type: 'fridge', floor: 0, x: 2, y: 8 },
    { type: 'stairs', floor: 1, x: 5, y: 4 }, { type: 'fridge', floor: 1, x: 5, y: 5 },
    { type: 'fridge', floor: 1, x: 2, y: 15 },
  ];
  for (let row = 0; row < 12; row++) {
    for (let column = 0; column < 4; column++) items.push({ type: 'seat', floor: 1, x: [0, 1, 3, 4][column], y: row + 2, number: row * 4 + column + 1 });
    items.push({ type: 'aisle', floor: 1, x: 2, y: row + 2 });
  }
  for (let row = 0; row < 4; row++) {
    for (let column = 0; column < 4; column++) items.push({ type: 'seat', floor: 0, x: [0, 1, 3, 4][column], y: row + 4, number: 49 + row * 4 + column });
    items.push({ type: 'aisle', floor: 0, x: 2, y: row + 4 });
  }
  return { name: 'Double Decker 64 poltronas — croqui', floors: 2, items };
}
export function generateLayout(capacity, floors = 1, deckCounts = null) {
  if (!Number.isSafeInteger(capacity) || capacity < 40 || capacity > 68) bad('Informe entre 40 e 68 poltronas.');
  if (![1, 2].includes(floors)) bad('Escolha um ou dois pisos.');
  const counts = deckCounts || (floors === 1 ? [capacity] : [Math.ceil(capacity / 2), Math.floor(capacity / 2)]);
  if (counts.length !== floors || counts.some(count => !Number.isSafeInteger(count) || count < 1) || counts.reduce((sum, count) => sum + count, 0) !== capacity) bad('Confira a quantidade de poltronas por piso.');
  const items = [];
  let number = 1;
  counts.forEach((count, floor) => {
    for (let index = 0; index < count; index++) {
      const row = Math.floor(index / 4);
      const x = [0, 1, 3, 4][index % 4];
      items.push({ type: 'seat', floor, x, y: row, number: number++ });
    }
  });
  return { name: `Layout genérico de ${capacity} poltronas`, floors, items };
}
export function validateLayout(layout, capacity) {
  if (!Number.isSafeInteger(capacity) || capacity < 40 || capacity > 68) bad('Informe entre 40 e 68 poltronas.');
  if (!layout || typeof layout !== 'object' || Array.isArray(layout) || typeof layout.name !== 'string' || !layout.name.trim() || layout.name.length > 120 || ![1, 2].includes(layout.floors) || !Array.isArray(layout.items) || layout.items.length > 1000) bad('Confira o nome, os pisos e os itens do layout.');
  const positions = new Set(), numbers = new Set();
  for (const item of layout.items) {
    if (!item || typeof item !== 'object' || !Number.isInteger(item.floor) || item.floor < 0 || item.floor >= layout.floors || !Number.isInteger(item.x) || item.x < 0 || item.x > 20 || !Number.isInteger(item.y) || item.y < 0 || item.y > 100 || (item.type !== 'seat' && !structures.has(item.type))) bad('Há um item inválido no layout.');
    const position = `${item.floor}:${item.x}:${item.y}`;
    if (positions.has(position)) bad('Dois itens ocupam a mesma posição.');
    positions.add(position);
    if (item.type === 'seat') {
      if (!Number.isSafeInteger(item.number) || item.number < 1 || numbers.has(item.number)) bad('Cada poltrona precisa de um número positivo e único.');
      numbers.add(item.number);
    }
  }
  if (numbers.size !== capacity) bad(`O layout precisa conter exatamente ${capacity} poltronas.`);
  return { name: layout.name.trim(), floors: layout.floors, items: layout.items.map(item => ({ type: item.type, floor: item.floor, x: item.x, y: item.y, ...(item.type === 'seat' ? { number: item.number } : {}) })) };
}
async function trip(id, transaction) {
  if (!/^[1-9]\d*$/.test(String(id))) throw new AppError(400, 'INVALID_ID', 'Identificador inválido.');
  const record = await Trip.findByPk(id, { transaction });
  if (!record) throw new AppError(404, 'TRIP_NOT_FOUND', 'Viagem não encontrada.');
  return record;
}
export const layoutService = {
  async templates() {
    const rows = await sequelize.query('SELECT id, name, floors FROM "BusTemplates" ORDER BY name, id', { type: QueryTypes.SELECT });
    return rows;
  },
  async saveTemplate(tripId, name) {
    const record = await trip(tripId);
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 120) bad('Informe um nome para o modelo.');
    const layout = validateLayout(await this.get(tripId), record.seatCapacity);
    return sequelize.transaction(async transaction => {
      const [rows] = await sequelize.query('INSERT INTO "BusTemplates" (name, floors, "createdAt", "updatedAt") VALUES (:name, :floors, NOW(), NOW()) RETURNING id', { replacements: { name: name.trim(), floors: layout.floors }, transaction });
      const id = rows[0].id;
      for (const item of layout.items) await sequelize.query('INSERT INTO "BusTemplateItems" ("templateId", type, floor, x, y, number, "createdAt", "updatedAt") VALUES (:id, :type, :floor, :x, :y, :number, NOW(), NOW())', { replacements: { id, type: item.type, floor: item.floor, x: item.x, y: item.y, number: item.number ?? null }, transaction });
      return { id, name: name.trim(), floors: layout.floors };
    });
  },
  async applyTemplate(tripId, templateId) {
    const record = await trip(tripId);
    if (!/^[1-9]\d*$/.test(String(templateId))) bad('Modelo inválido.');
    const [templates] = await sequelize.query('SELECT name, floors FROM "BusTemplates" WHERE id = :id', { replacements: { id: templateId } });
    if (!templates.length) throw new AppError(404, 'TEMPLATE_NOT_FOUND', 'Modelo não encontrado.');
    const [rows] = await sequelize.query('SELECT type, floor, x, y, number FROM "BusTemplateItems" WHERE "templateId" = :id ORDER BY id', { replacements: { id: templateId } });
    const layout = { name: templates[0].name, floors: templates[0].floors, items: rows.map(({ type, floor, x, y, number }) => ({ type, floor, x, y, ...(type === 'seat' ? { number } : {}) })) };
    await this.save(tripId, validateLayout(layout, record.seatCapacity));
    return layout;
  },
  async get(tripId, { transaction, persist = true } = {}) {
    const record = await trip(tripId, transaction);
    if (!record.seatCapacity) return null;
    const rows = await sequelize.query('SELECT layout FROM "TripBusLayouts" WHERE "tripId" = :tripId', { replacements: { tripId: record.id }, type: QueryTypes.SELECT, transaction });
    if (rows[0]) return rows[0].layout;
    // Backfill existing trips on first access so later template edits cannot change them.
    const layout = generateLayout(record.seatCapacity, record.busType === 'double' ? 2 : 1, record.busType === 'double' && record.lowerDeckSeats != null ? [record.lowerDeckSeats, record.upperDeckSeats] : null);
    if (!persist) return layout;
    await sequelize.query('INSERT INTO "TripBusLayouts" ("tripId", layout, "createdAt", "updatedAt") VALUES (:tripId, CAST(:layout AS jsonb), NOW(), NOW()) ON CONFLICT ("tripId") DO NOTHING', { replacements: { tripId: record.id, layout: JSON.stringify(layout) } });
    const saved = await sequelize.query('SELECT layout FROM "TripBusLayouts" WHERE "tripId" = :tripId', { replacements: { tripId: record.id }, type: QueryTypes.SELECT });
    return saved[0].layout;
  },
  async save(tripId, input) {
    const record = await trip(tripId);
    if (!record.seatCapacity) bad('Defina a capacidade da viagem antes de configurar o ônibus.');
    const layout = validateLayout(input, record.seatCapacity);
    const occupied = await Passenger.findAll({ attributes: ['seatNumber'], where: { tripId: record.id } });
    const seats = new Set(layout.items.filter(item => item.type === 'seat').map(item => item.number));
    if (occupied.some(person => person.seatNumber != null && !seats.has(person.seatNumber))) throw new AppError(409, 'SEAT_IN_USE', 'O layout remove uma poltrona ocupada. Mova o passageiro antes de salvar.');
    const [states] = await sequelize.query('SELECT "seatNumber" FROM "SeatStates" WHERE "tripId" = :tripId', { replacements: { tripId: record.id } });
    if (states.some(state => !seats.has(state.seatNumber))) throw new AppError(409, 'SEAT_IN_USE', 'O layout remove uma poltrona reservada ou bloqueada. Libere-a antes de salvar.');
    const lowerDeckSeats = layout.items.filter(item => item.type === 'seat' && item.floor === 0).length;
    const upperDeckSeats = layout.items.filter(item => item.type === 'seat' && item.floor === 1).length;
    await sequelize.transaction(async transaction => {
      await sequelize.query('INSERT INTO "TripBusLayouts" ("tripId", layout, "createdAt", "updatedAt") VALUES (:tripId, CAST(:layout AS jsonb), NOW(), NOW()) ON CONFLICT ("tripId") DO UPDATE SET layout = EXCLUDED.layout, "updatedAt" = NOW()', { replacements: { tripId: record.id, layout: JSON.stringify(layout) }, transaction });
      await record.update({ busType: layout.floors === 2 ? 'double' : 'single', lowerDeckSeats: layout.floors === 2 ? lowerDeckSeats : null, upperDeckSeats: layout.floors === 2 ? upperDeckSeats : null }, { transaction });
    });
    return layout;
  },
};
