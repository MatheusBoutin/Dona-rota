export async function up(qi, transaction) {
  await qi.sequelize.query(`
    CREATE TABLE "PaymentReceipts" (
      id uuid PRIMARY KEY,
      "passengerId" integer NOT NULL REFERENCES "Passengers"(id) ON DELETE RESTRICT,
      scope varchar(12) NOT NULL CHECK (scope IN ('payment', 'bus', 'hotel', 'complete')),
      "paymentIds" integer[] NOT NULL,
      snapshot jsonb NOT NULL,
      "issuedAt" timestamptz NOT NULL DEFAULT now(),
      "invalidatedAt" timestamptz
    );
    CREATE INDEX payment_receipts_passenger_scope_idx ON "PaymentReceipts" ("passengerId", scope, "issuedAt" DESC);
    CREATE INDEX payment_receipts_payments_idx ON "PaymentReceipts" USING gin ("paymentIds");

    CREATE FUNCTION invalidate_payment_receipts() RETURNS trigger LANGUAGE plpgsql AS $receipt$
    BEGIN
      IF TG_OP = 'UPDATE' THEN
        IF ROW(OLD.amount, OLD.method, OLD."paidOn", OLD.category, OLD."passengerId", OLD."canceledAt")
           IS NOT DISTINCT FROM ROW(NEW.amount, NEW.method, NEW."paidOn", NEW.category, NEW."passengerId", NEW."canceledAt") THEN
          RETURN NEW;
        END IF;
      END IF;
      UPDATE "PaymentReceipts" SET "invalidatedAt" = now()
      WHERE "invalidatedAt" IS NULL AND "paymentIds" @> ARRAY[OLD.id];
      RETURN NULL;
    END;
    $receipt$;
    CREATE TRIGGER payment_receipts_invalidation
    AFTER UPDATE OR DELETE ON "Payments"
    FOR EACH ROW EXECUTE FUNCTION invalidate_payment_receipts();
  `, { transaction });
}
