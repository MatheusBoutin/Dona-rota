// Only these fields may appear in stored snapshots. Private fields are compared,
// when relevant, to record that an edit happened without retaining their contents.
const sources = [
  ['Trips', 'self', 'trip', 'trip', 'destination,travelDate,seatCapacity,fundraisingGoal,defaultPassengerAmount,defaultBusAmount,defaultHotelAmount,closedAt,deletedAt'],
  ['Passengers', 'trip', 'passenger', 'passengers', 'seatNumber,deletedAt'],
  ['Passengers', 'trip', 'passenger', 'rates', 'agreedAmount,busAmount,hotelAmount,hotelRate,busUsesDefault,hotelUsesDefault,legacyTermsReviewed'],
  ['Passengers', 'trip', 'passenger', 'courtesies', 'complimentary,busCourtesy,hotelCourtesy', 'busCourtesyNote,hotelCourtesyNote'],
  ['Passengers', 'trip', 'passenger', 'lodging', 'roomId,lodgingOptOut', 'lodgingNotes'],
  ['People', 'person', 'passenger', 'passengers', '', 'name,phone,emergencyName,emergencyPhone,cpf,rg,birthDate', 'UPDATE'],
  ['PassengerAttachments', 'passenger', 'attachment', 'passengers', 'passengerId', '', 'INSERT OR DELETE'],
  ['PassengerMoves', 'trip', 'move', 'seats', 'passengerId,otherPassengerId,fromSeat,toSeat', '', 'INSERT OR DELETE'],
  ['SeatStates', 'trip', 'seat', 'seats', 'status'],
  ['TripBusLayouts', 'trip', 'layout', 'seats', '', 'layout', 'UPDATE'],
  ['Payments', 'passenger', 'payment', 'payments', 'passengerId,amount,category,method,paidOn,canceledAt', 'notes'],
  ['Rooms', 'trip', 'room', 'lodging', 'capacity', 'label,number,floor,notes'],
  ['Expenses', 'trip', 'expense', 'expenses', 'category,amount,dueOn,deletedAt', 'description,notes'],
  ['ExpensePayments', 'expense', 'expensePayment', 'expenses', 'expenseId,amount,paidOn'],
  ['PaymentReceipts', 'passenger', 'receipt', 'receipts', 'passengerId,scope,paymentIds,invalidatedAt'],
];

export async function up(qi, transaction) {
  await qi.sequelize.query(`
    CREATE TABLE "TripAuditEvents" (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      "tripId" integer NOT NULL,
      "occurredAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
      "actorId" text,
      category text NOT NULL,
      operation text NOT NULL,
      entity text NOT NULL,
      "entityId" text NOT NULL,
      "before" jsonb,
      "after" jsonb
    );
    CREATE INDEX trip_audit_timeline ON "TripAuditEvents" ("tripId", "occurredAt" DESC, id DESC);
    CREATE INDEX trip_audit_category ON "TripAuditEvents" ("tripId", category, "occurredAt" DESC, id DESC);

    CREATE FUNCTION reject_trip_audit_changes() RETURNS trigger LANGUAGE plpgsql AS $audit$
    BEGIN
      RAISE EXCEPTION 'Trip audit history is append-only' USING ERRCODE = '55000';
    END;
    $audit$;
    CREATE TRIGGER trip_audit_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON "TripAuditEvents"
      FOR EACH STATEMENT EXECUTE FUNCTION reject_trip_audit_changes();

    CREATE FUNCTION record_trip_audit() RETURNS trigger LANGUAGE plpgsql AS $audit$
    DECLARE
      previous jsonb;
      incoming jsonb;
      source jsonb;
      old_values jsonb;
      new_values jsonb;
      target_trip integer;
      target_id text;
      action text := CASE TG_OP WHEN 'INSERT' THEN 'created' WHEN 'DELETE' THEN 'removed' ELSE 'updated' END;
      entity_type text := TG_ARGV[1];
      event_category text := TG_ARGV[2];
      fields text[] := string_to_array(TG_ARGV[3], ',');
      private_fields text[] := string_to_array(TG_ARGV[4], ',');
    BEGIN
      IF entity_type = 'attachment' THEN
        IF TG_OP <> 'INSERT' THEN previous := jsonb_build_object('id', OLD.id, 'passengerId', OLD."passengerId"); END IF;
        IF TG_OP <> 'DELETE' THEN incoming := jsonb_build_object('id', NEW.id, 'passengerId', NEW."passengerId"); END IF;
      ELSE
        IF TG_OP <> 'INSERT' THEN previous := to_jsonb(OLD); END IF;
        IF TG_OP <> 'DELETE' THEN incoming := to_jsonb(NEW); END IF;
      END IF;
      source := coalesce(incoming, previous);
      target_id := source->>'id';

      IF entity_type = 'passenger' AND TG_ARGV[0] = 'trip' THEN
        -- Moves are recorded once from PassengerMoves, including swaps and undo.
        IF event_category = 'passengers' AND TG_OP = 'UPDATE'
           AND previous->'deletedAt' = incoming->'deletedAt' THEN RETURN NULL; END IF;
        IF event_category <> 'passengers' AND (TG_OP <> 'UPDATE'
           OR previous->'deletedAt' <> incoming->'deletedAt') THEN RETURN NULL; END IF;
        IF event_category = 'courtesies' THEN
          previous := previous || jsonb_build_object('busCourtesy', coalesce(OLD."busAmount" = 0, false),
            'hotelCourtesy', coalesce(OLD."hotelRate" = 'courtesy', OLD."hotelAmount" = 0, false));
          incoming := incoming || jsonb_build_object('busCourtesy', coalesce(NEW."busAmount" = 0, false),
            'hotelCourtesy', coalesce(NEW."hotelRate" = 'courtesy', NEW."hotelAmount" = 0, false));
        END IF;
      END IF;

      IF TG_OP = 'UPDATE' THEN
        IF previous->>'deletedAt' IS NULL AND incoming->>'deletedAt' IS NOT NULL THEN action := 'removed';
        ELSIF previous->>'deletedAt' IS NOT NULL AND incoming->>'deletedAt' IS NULL THEN action := 'restored';
        ELSIF previous->>'closedAt' IS NULL AND incoming->>'closedAt' IS NOT NULL THEN action := 'closed';
        ELSIF previous->>'closedAt' IS NOT NULL AND incoming->>'closedAt' IS NULL THEN action := 'reopened';
        ELSIF previous->>'canceledAt' IS NULL AND incoming->>'canceledAt' IS NOT NULL THEN action := 'canceled';
        ELSIF previous->>'invalidatedAt' IS NULL AND incoming->>'invalidatedAt' IS NOT NULL THEN action := 'invalidated';
        END IF;
      END IF;

      IF entity_type = 'move' THEN
        target_id := source->>'passengerId';
        old_values := jsonb_strip_nulls(jsonb_build_object('seatNumber', source->'fromSeat', 'otherPassengerId', source->'otherPassengerId'));
        new_values := jsonb_strip_nulls(jsonb_build_object('seatNumber', source->'toSeat', 'otherPassengerId', source->'otherPassengerId'));
        IF TG_OP = 'DELETE' THEN
          action := 'undone';
          old_values := jsonb_strip_nulls(jsonb_build_object('seatNumber', source->'toSeat', 'otherPassengerId', source->'otherPassengerId'));
          new_values := jsonb_strip_nulls(jsonb_build_object('seatNumber', source->'fromSeat', 'otherPassengerId', source->'otherPassengerId'));
        ELSE
          action := CASE WHEN source->>'otherPassengerId' IS NULL THEN 'moved' ELSE 'swapped' END;
        END IF;
      ELSIF entity_type = 'seat' THEN
        target_id := source->>'seatNumber';
        action := 'updated';
        old_values := jsonb_build_object('status', coalesce(previous->>'status', 'free'));
        new_values := jsonb_build_object('status', coalesce(incoming->>'status', 'free'));
        IF old_values = new_values THEN RETURN NULL; END IF;
      ELSE
        SELECT jsonb_object_agg(key, previous->key) FILTER (WHERE previous IS NOT NULL),
               jsonb_object_agg(key, incoming->key) FILTER (WHERE incoming IS NOT NULL)
        INTO old_values, new_values
        FROM unnest(fields) AS keys(key)
        WHERE action <> 'updated' OR previous->key IS DISTINCT FROM incoming->key;
        IF action = 'updated' AND old_values IS NULL AND NOT EXISTS (
          SELECT 1 FROM unnest(private_fields) AS keys(key)
          WHERE previous->key IS DISTINCT FROM incoming->key
        ) THEN RETURN NULL; END IF;
      END IF;

      CASE TG_ARGV[0]
        WHEN 'self' THEN target_trip := (source->>'id')::integer;
        WHEN 'trip' THEN target_trip := (source->>'tripId')::integer;
        WHEN 'passenger' THEN
          SELECT "tripId" INTO target_trip FROM "Passengers" WHERE id = (source->>'passengerId')::integer;
        WHEN 'expense' THEN
          SELECT "tripId" INTO target_trip FROM "Expenses" WHERE id = (source->>'expenseId')::integer;
        WHEN 'person' THEN
          INSERT INTO "TripAuditEvents" ("tripId", category, operation, entity, "entityId")
          SELECT "tripId", event_category, 'profileUpdated', entity_type, id::text
          FROM "Passengers" WHERE "personId" = (source->>'id')::integer AND "deletedAt" IS NULL;
          RETURN NULL;
      END CASE;

      IF target_trip IS NOT NULL THEN
        INSERT INTO "TripAuditEvents" ("tripId", category, operation, entity, "entityId", "before", "after")
        VALUES (target_trip, event_category, action, entity_type, target_id, old_values, new_values);
      END IF;
      RETURN NULL;
    END;
    $audit$;
  `, { transaction });

  for (const [table, relation, entity, category, fields, privateFields = '', events = 'INSERT OR UPDATE OR DELETE'] of sources) {
    await qi.sequelize.query(`
      CREATE TRIGGER audit_${category} AFTER ${events} ON "${table}"
        FOR EACH ROW EXECUTE FUNCTION record_trip_audit('${relation}', '${entity}', '${category}', '${fields}', '${privateFields}')
    `, { transaction });
  }
}
