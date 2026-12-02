import { DataTypes } from 'sequelize';

export async function up(qi, transaction) {
  await qi.createTable('Rooms', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    tripId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Trips', key: 'id' } },
    label: { type: DataTypes.STRING(100) },
    number: { type: DataTypes.STRING(30) },
    floor: { type: DataTypes.STRING(30) },
    capacity: { type: DataTypes.INTEGER, allowNull: false },
    notes: { type: DataTypes.TEXT },
    createdAt: { type: DataTypes.DATE, allowNull: false },
    updatedAt: { type: DataTypes.DATE, allowNull: false },
  }, { transaction });
  await qi.addColumn('Passengers', 'roomId', { type: DataTypes.INTEGER }, { transaction });
  await qi.addColumn('Passengers', 'lodgingOptOut', { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false }, { transaction });
  await qi.addColumn('Passengers', 'lodgingNotes', { type: DataTypes.TEXT }, { transaction });
  await qi.sequelize.query(`
    ALTER TABLE "Rooms" ADD CONSTRAINT rooms_trip_room_unique UNIQUE ("tripId", id),
      ADD CONSTRAINT rooms_capacity_valid CHECK (capacity BETWEEN 1 AND 100);
    ALTER TABLE "Passengers" ADD CONSTRAINT passengers_room_trip_fk
      FOREIGN KEY ("tripId", "roomId") REFERENCES "Rooms" ("tripId", id),
      ADD CONSTRAINT passengers_lodging_valid CHECK (NOT "lodgingOptOut" OR "roomId" IS NULL);
  `, { transaction });
  await qi.addIndex('Passengers', ['tripId', 'roomId'], { name: 'passengers_trip_room_idx', transaction });
}
