import { DataTypes } from 'sequelize';

export async function up(qi, transaction) {
  await qi.addColumn('Trips', 'defaultPassengerAmount', { type: DataTypes.DECIMAL(12, 2), allowNull: true }, { transaction });
  await qi.renameColumn('Passengers', 'amountDue', 'agreedAmount', { transaction });
  await qi.changeColumn('Passengers', 'agreedAmount', { type: DataTypes.DECIMAL(12, 2), allowNull: true, defaultValue: null }, { transaction });
  // The old zero default did not distinguish an agreed free ride from an unset price.
  await qi.sequelize.query('UPDATE "Passengers" SET "agreedAmount" = NULL WHERE "agreedAmount" = 0', { transaction });
  await qi.addColumn('Passengers', 'complimentary', { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false }, { transaction });
  await qi.addColumn('Passengers', 'deletedAt', { type: DataTypes.DATE, allowNull: true }, { transaction });
  await qi.createTable('Payments', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    passengerId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Passengers', key: 'id' }, onDelete: 'RESTRICT' },
    amount: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    method: { type: DataTypes.STRING(20), allowNull: false },
    paidOn: { type: DataTypes.DATEONLY, allowNull: false },
    notes: { type: DataTypes.TEXT, allowNull: true },
    idempotencyKey: { type: DataTypes.UUID, allowNull: false },
    canceledAt: { type: DataTypes.DATE, allowNull: true },
    createdAt: { type: DataTypes.DATE, allowNull: false },
    updatedAt: { type: DataTypes.DATE, allowNull: false },
  }, { transaction });
  await qi.addIndex('Payments', ['passengerId', 'idempotencyKey'], { unique: true, name: 'payments_passenger_request_unique', transaction });
  await qi.addIndex('Payments', ['passengerId', 'canceledAt'], { name: 'payments_passenger_active_idx', transaction });
  await qi.sequelize.query('ALTER TABLE "Payments" ADD CONSTRAINT payments_amount_positive CHECK (amount > 0)', { transaction });
  await qi.sequelize.query('ALTER TABLE "Passengers" ADD CONSTRAINT passengers_agreed_positive CHECK ("agreedAmount" IS NULL OR "agreedAmount" > 0)', { transaction });
  await qi.sequelize.query('ALTER TABLE "Trips" ADD CONSTRAINT trips_default_amount_positive CHECK ("defaultPassengerAmount" IS NULL OR "defaultPassengerAmount" > 0)', { transaction });
}
