import { QueryTypes } from 'sequelize';
import sequelize from '../config/database.js';
import { AppError, tripService } from './tripService.js';

const categories = ['trip', 'passengers', 'seats', 'payments', 'rates', 'courtesies', 'lodging', 'expenses', 'receipts'];
const pageSize = 40;

export async function listTripAudit(id, { category, before }) {
  if ((category !== undefined && !categories.includes(category)) ||
      (before !== undefined && (typeof before !== 'string' || !/^[1-9]\d{0,18}$/.test(before) || BigInt(before) > 9223372036854775807n))) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Confira o filtro e a página do histórico.');
  }
  const trip = await tripService.get(id);
  const events = await sequelize.query(`
    SELECT id, "occurredAt", "actorId", category, operation, entity, "entityId", "before", "after"
    FROM "TripAuditEvents"
    WHERE "tripId" = :tripId
      ${category ? 'AND category = :category' : ''}
      ${before ? `AND ("occurredAt", id) < (
        SELECT "occurredAt", id FROM "TripAuditEvents" WHERE "tripId" = :tripId AND id = :before
      )` : ''}
    ORDER BY "occurredAt" DESC, id DESC
    LIMIT :limit
  `, {
    replacements: { tripId: trip.id, category, before, limit: pageSize + 1 },
    type: QueryTypes.SELECT,
  });
  const nextCursor = events.length > pageSize ? events[pageSize - 1].id : null;
  return { events: events.slice(0, pageSize), nextCursor };
}
