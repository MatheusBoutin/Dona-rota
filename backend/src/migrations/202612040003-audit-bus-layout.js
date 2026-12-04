export async function up(qi, transaction) {
  await qi.sequelize.query(`
    CREATE FUNCTION audit_bus_layout() RETURNS trigger LANGUAGE plpgsql AS $audit$
    DECLARE
      previous jsonb;
      incoming jsonb;
      changed_before jsonb;
      changed_after jsonb;
    BEGIN
      SELECT coalesce(jsonb_object_agg(item->>'number', jsonb_build_array(item->'x', item->'y', item->'floor')), '{}'::jsonb)
      INTO previous FROM jsonb_array_elements(OLD.layout->'items') AS item WHERE item->>'type' = 'seat';
      SELECT coalesce(jsonb_object_agg(item->>'number', jsonb_build_array(item->'x', item->'y', item->'floor')), '{}'::jsonb)
      INTO incoming FROM jsonb_array_elements(NEW.layout->'items') AS item WHERE item->>'type' = 'seat';

      IF previous IS DISTINCT FROM incoming THEN
        SELECT jsonb_agg(jsonb_build_array(key::integer, previous->key) ORDER BY key::integer) FILTER (WHERE previous ? key),
               jsonb_agg(jsonb_build_array(key::integer, incoming->key) ORDER BY key::integer) FILTER (WHERE incoming ? key)
        INTO changed_before, changed_after
        FROM jsonb_object_keys(previous || incoming) AS seats(key)
        WHERE previous->key IS DISTINCT FROM incoming->key;
        INSERT INTO "TripAuditEvents" ("tripId", category, operation, entity, "entityId", "before", "after")
        VALUES (NEW."tripId", 'seats', 'updated', 'layout', NEW."tripId"::text,
          jsonb_build_object('seatCount', jsonb_array_length(jsonb_path_query_array(previous, '$.*')), 'seatPositions', changed_before),
          jsonb_build_object('seatCount', jsonb_array_length(jsonb_path_query_array(incoming, '$.*')), 'seatPositions', changed_after));
      END IF;
      RETURN NULL;
    END;
    $audit$;
    DROP TRIGGER audit_seats ON "TripBusLayouts";
    CREATE TRIGGER audit_seats AFTER UPDATE OF layout ON "TripBusLayouts"
      FOR EACH ROW EXECUTE FUNCTION audit_bus_layout();
  `, { transaction });
}
