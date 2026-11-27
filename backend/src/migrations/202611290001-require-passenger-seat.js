export async function up(qi, transaction) {
  const [unseated] = await qi.sequelize.query('SELECT id, "tripId" FROM "Passengers" WHERE "seatNumber" IS NULL ORDER BY "tripId", id', { transaction });
  for (const passenger of unseated) {
    const [trips] = await qi.sequelize.query('SELECT "seatCapacity" FROM "Trips" WHERE id = :tripId', { replacements: { tripId: passenger.tripId }, transaction });
    const capacity = trips[0]?.seatCapacity;
    const [layouts] = await qi.sequelize.query('SELECT layout FROM "TripBusLayouts" WHERE "tripId" = :tripId', { replacements: { tripId: passenger.tripId }, transaction });
    const numbers = layouts.length ? layouts[0].layout.items.filter(item => item.type === 'seat').map(item => item.number).sort((a, b) => a - b) : Array.from({ length: capacity || 0 }, (_, index) => index + 1);
    const [used] = await qi.sequelize.query('SELECT "seatNumber" FROM "Passengers" WHERE "tripId" = :tripId AND "seatNumber" IS NOT NULL UNION SELECT "seatNumber" FROM "SeatStates" WHERE "tripId" = :tripId', { replacements: { tripId: passenger.tripId }, transaction });
    const unavailable = new Set(used.map(row => row.seatNumber));
    const number = numbers.find(candidate => !unavailable.has(candidate));
    if (!number) throw new Error(`A viagem ${passenger.tripId} não tem poltrona livre para vincular o passageiro ${passenger.id}. Libere uma poltrona e execute a migration novamente.`);
    await qi.sequelize.query('UPDATE "Passengers" SET "seatNumber" = :number, "updatedAt" = NOW() WHERE id = :id', { replacements: { number, id: passenger.id }, transaction });
  }
  await qi.sequelize.query('ALTER TABLE "Passengers" ALTER COLUMN "seatNumber" SET NOT NULL', { transaction });
}
