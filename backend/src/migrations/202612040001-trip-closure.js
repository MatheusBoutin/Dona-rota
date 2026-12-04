import { DataTypes } from 'sequelize';

export async function up(qi, transaction) {
  await qi.addColumn('Trips', 'closedAt', { type: DataTypes.DATE, allowNull: true }, { transaction });
  await qi.sequelize.query(`
    CREATE FUNCTION protect_closed_trip() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE
      previous jsonb;
      incoming jsonb;
      trip_ids integer[];
      closed boolean;
    BEGIN
      IF TG_OP <> 'INSERT' THEN previous := to_jsonb(OLD); END IF;
      IF TG_OP <> 'DELETE' THEN incoming := to_jsonb(NEW); END IF;

      CASE TG_ARGV[0]
        WHEN 'trip' THEN
          closed := OLD."closedAt" IS NOT NULL AND (
            TG_OP = 'DELETE' OR OLD."closedAt" IS NOT DISTINCT FROM NEW."closedAt"
            OR NEW."closedAt" IS NOT NULL
            OR (previous - 'closedAt' - 'updatedAt') <> (incoming - 'closedAt' - 'updatedAt')
          );
        WHEN 'passenger' THEN
          SELECT array_agg(DISTINCT "tripId") INTO trip_ids FROM "Passengers"
          WHERE id IN ((previous->>'passengerId')::integer, (incoming->>'passengerId')::integer);
        WHEN 'expense' THEN
          SELECT array_agg(DISTINCT "tripId") INTO trip_ids FROM "Expenses"
          WHERE id IN ((previous->>'expenseId')::integer, (incoming->>'expenseId')::integer);
        WHEN 'person' THEN
          SELECT array_agg(DISTINCT "tripId") INTO trip_ids FROM "Passengers" WHERE "personId" = OLD.id;
        ELSE
          trip_ids := ARRAY[(previous->>'tripId')::integer, (incoming->>'tripId')::integer];
      END CASE;

      IF trip_ids IS NOT NULL THEN
        SELECT bool_or(t."closedAt" IS NOT NULL) INTO closed
        FROM (SELECT "closedAt" FROM "Trips" WHERE id = ANY(trip_ids) ORDER BY id FOR NO KEY UPDATE) t;
      END IF;
      IF closed THEN
        RAISE EXCEPTION USING ERRCODE = '23514', CONSTRAINT = 'trip_closed',
          MESSAGE = 'A viagem está encerrada. Reabra a viagem para alterar seus dados.';
      END IF;
      IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
      RETURN NEW;
    END;
    $$;
    CREATE TRIGGER protect_closed_trip BEFORE UPDATE OR DELETE ON "Trips"
      FOR EACH ROW EXECUTE FUNCTION protect_closed_trip('trip');
  `, { transaction });
  const tables = {
    tripId: ['Passengers', 'SeatStates', 'PassengerMoves', 'TripBusLayouts', 'Rooms', 'Expenses'],
    passenger: ['Payments', 'PassengerAttachments', 'PaymentReceipts'],
    expense: ['ExpensePayments'],
    person: ['People'],
  };
  for (const [relation, names] of Object.entries(tables)) {
    for (const table of names) {
      const events = relation === 'person' ? 'UPDATE OR DELETE' : 'INSERT OR UPDATE OR DELETE';
      await qi.sequelize.query(`
        CREATE TRIGGER protect_closed_trip BEFORE ${events} ON "${table}"
        FOR EACH ROW EXECUTE FUNCTION protect_closed_trip('${relation}')
      `, { transaction });
    }
  }
}
