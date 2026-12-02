import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import sequelize from '../src/config/database.js';
import { doubleDecker64 } from '../src/services/layoutService.js';

test('PostgreSQL persiste configuração, layout e passageiros juntos', { skip: process.env.RUN_DB_INTEGRATION !== '1' }, async () => {
  const rollback = new Error('rollback de teste');
  await assert.rejects(sequelize.transaction(async transaction => {
    const [trips] = await sequelize.query('INSERT INTO "Trips" (destination, "seatCapacity", "busType", "lowerDeckSeats", "upperDeckSeats", "createdAt", "updatedAt") VALUES (:destination, 64, :busType, 16, 48, NOW(), NOW()) RETURNING id', { replacements: { destination: 'Teste de integração', busType: 'double' }, transaction });
    const tripId = trips[0].id;
    await sequelize.query('INSERT INTO "TripBusLayouts" ("tripId", layout, "createdAt", "updatedAt") VALUES (:tripId, CAST(:layout AS jsonb), NOW(), NOW())', { replacements: { tripId, layout: JSON.stringify(doubleDecker64()) }, transaction });
    await sequelize.query('INSERT INTO "Passengers" ("tripId", "seatNumber", name, phone, "emergencyName", "emergencyPhone", "agreedAmount", "createdAt", "updatedAt") VALUES (:tripId, 49, :name, :phone, :emergencyName, :emergencyPhone, 125.50, NOW(), NOW())', { replacements: { tripId, name: 'Ana', phone: '11999999999', emergencyName: 'Maria', emergencyPhone: '11888888888' }, transaction });
    const [rows] = await sequelize.query('SELECT t."seatCapacity", t."lowerDeckSeats", t."upperDeckSeats", l.layout, p."seatNumber", p."agreedAmount" FROM "Trips" t JOIN "TripBusLayouts" l ON l."tripId" = t.id JOIN "Passengers" p ON p."tripId" = t.id WHERE t.id = :tripId', { replacements: { tripId }, transaction });
    assert.equal(rows[0].seatCapacity, 64);
    assert.equal(rows[0].lowerDeckSeats + rows[0].upperDeckSeats, 64);
    assert.equal(rows[0].layout.items.filter(item => item.type === 'seat').length, 64);
    assert.equal(rows[0].seatNumber, 49);
    assert.equal(Number(rows[0].agreedAmount), 125.5);
    throw rollback;
  }), error => error === rollback);
  await sequelize.close();
});
