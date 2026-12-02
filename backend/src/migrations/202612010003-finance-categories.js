import { DataTypes } from 'sequelize';

export async function up(qi, transaction) {
  for (const field of ['busAmount', 'hotelAmount']) {
    await qi.addColumn('Passengers', field, { type: DataTypes.DECIMAL(12, 2), allowNull: true }, { transaction });
  }
  await qi.addColumn('Payments', 'category', { type: DataTypes.STRING(10), allowNull: true }, { transaction });
  await qi.sequelize.query(`ALTER TABLE "Payments" ADD CONSTRAINT payments_category_valid CHECK (category IN ('bus', 'hotel'))`, { transaction });
  await qi.sequelize.query('ALTER TABLE "Passengers" ADD CONSTRAINT passengers_category_amounts_valid CHECK ("busAmount" >= 0 AND "hotelAmount" >= 0)', { transaction });
}
