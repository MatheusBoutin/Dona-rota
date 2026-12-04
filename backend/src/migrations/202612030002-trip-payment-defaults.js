import { DataTypes } from 'sequelize';

export async function up(qi, transaction) {
  for (const field of ['defaultBusAmount', 'defaultHotelAmount']) {
    await qi.addColumn('Trips', field, { type: DataTypes.DECIMAL(12, 2), allowNull: true }, { transaction });
  }
  for (const field of ['busUsesDefault', 'hotelUsesDefault', 'legacyTermsReviewed']) {
    await qi.addColumn('Passengers', field, { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false }, { transaction });
  }
  await qi.sequelize.query('ALTER TABLE "Trips" ADD CONSTRAINT trips_payment_defaults_positive CHECK ("defaultBusAmount" > 0 AND "defaultHotelAmount" > 0)', { transaction });
}
