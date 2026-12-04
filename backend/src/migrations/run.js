import 'dotenv/config';
import sequelize from '../config/database.js';
import { up as trips } from './202611220001-create-trips.js';
import { up as passengers } from './202611230001-create-passengers.js';
import { up as busLayouts } from './202611260001-create-bus-layouts.js';
import { up as busConfiguration } from './202611270001-add-bus-configuration.js';
import { up as passengerManagement } from './202611280001-passenger-management.js';
import { up as requirePassengerSeat } from './202611290001-require-passenger-seat.js';
import { up as financialFoundation } from './202611300001-financial-foundation.js';
import { up as activePassengerSeatIndex } from './202612010001-active-passenger-seat-index.js';
import { up as passengerDocuments } from './202612010002-passenger-documents.js';
import { up as financeCategories } from './202612010003-finance-categories.js';
import { up as lodging } from './202612010004-lodging.js';
import { up as expenses } from './202612010005-expenses.js';
import { up as people } from './202612010006-people.js';
import { up as receipts } from './202612020001-payment-receipts.js';
import { up as paymentTerms } from './202612030001-passenger-payment-terms.js';
import { up as tripDefaults } from './202612030002-trip-payment-defaults.js';
import { up as tripClosure } from './202612040001-trip-closure.js';
import { up as tripAudit } from './202612040002-trip-audit.js';
import { up as auditBusLayout } from './202612040003-audit-bus-layout.js';
try {
  await sequelize.query('CREATE TABLE IF NOT EXISTS "SchemaMigrations" (name VARCHAR(255) PRIMARY KEY)');
  for (const [name, up] of [['202611220001-create-trips', trips], ['202611230001-create-passengers', passengers], ['202611260001-create-bus-layouts', busLayouts], ['202611270001-add-bus-configuration', busConfiguration], ['202611280001-passenger-management', passengerManagement], ['202611290001-require-passenger-seat', requirePassengerSeat], ['202611300001-financial-foundation', financialFoundation], ['202612010001-active-passenger-seat-index', activePassengerSeatIndex], ['202612010002-passenger-documents', passengerDocuments], ['202612010003-finance-categories', financeCategories], ['202612010004-lodging', lodging], ['202612010005-expenses', expenses], ['202612010006-people', people], ['202612020001-payment-receipts', receipts], ['202612030001-passenger-payment-terms', paymentTerms], ['202612030002-trip-payment-defaults', tripDefaults], ['202612040001-trip-closure', tripClosure], ['202612040002-trip-audit', tripAudit], ['202612040003-audit-bus-layout', auditBusLayout]]) {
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
