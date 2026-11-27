import 'dotenv/config';
import sequelize from '../config/database.js';
import { up as trips } from './202611220001-create-trips.js';
import { up as passengers } from './202611230001-create-passengers.js';
import { up as busLayouts } from './202611260001-create-bus-layouts.js';
import { up as busConfiguration } from './202611270001-add-bus-configuration.js';
import { up as passengerManagement } from './202611280001-passenger-management.js';
import { up as requirePassengerSeat } from './202611290001-require-passenger-seat.js';
try {
  await sequelize.query('CREATE TABLE IF NOT EXISTS "SchemaMigrations" (name VARCHAR(255) PRIMARY KEY)');
  for (const [name, up] of [['202611220001-create-trips', trips], ['202611230001-create-passengers', passengers], ['202611260001-create-bus-layouts', busLayouts], ['202611270001-add-bus-configuration', busConfiguration], ['202611280001-passenger-management', passengerManagement], ['202611290001-require-passenger-seat', requirePassengerSeat]]) {
    await sequelize.transaction(async transaction => {
      const [rows] = await sequelize.query('SELECT name FROM "SchemaMigrations" WHERE name = :name', { replacements: { name }, transaction });
      if (rows.length) return;
      await up(sequelize.getQueryInterface(), transaction);
      await sequelize.query('INSERT INTO "SchemaMigrations" (name) VALUES (:name)', { replacements: { name }, transaction });
      console.log(`Migration aplicada: ${name}`);
    });
  }
} catch (error) { console.error('Falha na migration:', error); process.exitCode = 1; }
finally { await sequelize.close(); }
