import { DataTypes } from 'sequelize';

export async function up(qi, transaction) {
  await qi.addColumn('Passengers', 'hotelRate', { type: DataTypes.STRING(12), allowNull: true }, { transaction });
  for (const field of ['busCourtesyNote', 'hotelCourtesyNote']) {
    await qi.addColumn('Passengers', field, { type: DataTypes.STRING(500), allowNull: true }, { transaction });
  }
  await qi.sequelize.query('ALTER TABLE "Passengers" ADD CONSTRAINT passengers_hotel_rate_valid CHECK ("hotelRate" IN (\'full\', \'half\', \'courtesy\'))', { transaction });
}
