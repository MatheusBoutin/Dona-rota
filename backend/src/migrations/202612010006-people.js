import { DataTypes } from 'sequelize';

export async function up(qi, transaction) {
  await qi.createTable('People', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    name: { type: DataTypes.STRING(255), allowNull: false },
    phone: DataTypes.STRING(30),
    emergencyName: DataTypes.STRING(255),
    emergencyPhone: DataTypes.STRING(30),
    cpf: DataTypes.STRING(14),
    rg: DataTypes.STRING(30),
    birthDate: DataTypes.DATEONLY,
    createdAt: { type: DataTypes.DATE, allowNull: false },
    updatedAt: { type: DataTypes.DATE, allowNull: false },
  }, { transaction });
  await qi.addColumn('Passengers', 'personId', { type: DataTypes.INTEGER }, { transaction });
  // Link only matching legacy records with a CPF and distinct trips. Keep conflicting data intact.
  await qi.sequelize.query(`
    WITH legacy AS (
      SELECT *, regexp_replace(cpf, '[^0-9]', '', 'g') AS digits,
        jsonb_build_array(name, phone, "emergencyName", "emergencyPhone", rg, "birthDate") AS identity
      FROM "Passengers"
    ), groups AS (
      SELECT *, count(*) OVER (PARTITION BY digits, identity, "tripId") AS same_trip FROM legacy
    ), mapped AS (
      SELECT *, CASE WHEN digits ~ '^[0-9]{11}$' AND max(same_trip) OVER (PARTITION BY digits, identity) = 1
        THEN min(id) OVER (PARTITION BY digits, identity) ELSE id END AS profile_id
      FROM groups
    ), inserted AS (
      INSERT INTO "People" (id, name, phone, "emergencyName", "emergencyPhone", cpf, rg, "birthDate", "createdAt", "updatedAt")
      SELECT id, name, phone, "emergencyName", "emergencyPhone", cpf, rg, "birthDate", "createdAt", "updatedAt"
      FROM mapped WHERE id = profile_id RETURNING id
    )
    UPDATE "Passengers" AS p SET "personId" = mapped.profile_id
    FROM mapped JOIN inserted ON inserted.id = mapped.profile_id WHERE p.id = mapped.id;
    SELECT setval(pg_get_serial_sequence('"People"', 'id'), coalesce(max(id), 1), count(*) > 0) FROM "People";
    ALTER TABLE "Passengers" ALTER COLUMN "personId" SET NOT NULL,
      ADD CONSTRAINT passengers_person_fk FOREIGN KEY ("personId") REFERENCES "People" (id) ON DELETE RESTRICT;
    CREATE UNIQUE INDEX passengers_active_trip_person_unique ON "Passengers" ("tripId", "personId") WHERE "deletedAt" IS NULL;
    CREATE INDEX passengers_person_history ON "Passengers" ("personId");
    CREATE INDEX people_cpf_digits ON "People" (regexp_replace(cpf, '[^0-9]', '', 'g')) WHERE cpf IS NOT NULL;
  `, { transaction });
}
