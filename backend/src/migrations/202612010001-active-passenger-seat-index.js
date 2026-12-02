export async function up(qi, transaction) {
  await qi.removeIndex('Passengers', 'passengers_trip_seat_unique', { transaction });
  await qi.sequelize.query('CREATE UNIQUE INDEX passengers_trip_seat_active_unique ON "Passengers" ("tripId", "seatNumber") WHERE "deletedAt" IS NULL', { transaction });
}
