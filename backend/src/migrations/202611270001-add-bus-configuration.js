import { DataTypes } from 'sequelize';

export async function up(qi, transaction) {
  await qi.addColumn('Trips', 'busType', { type: DataTypes.STRING(20), allowNull: true }, { transaction });
  await qi.addColumn('Trips', 'lowerDeckSeats', { type: DataTypes.INTEGER, allowNull: true }, { transaction });
  await qi.addColumn('Trips', 'upperDeckSeats', { type: DataTypes.INTEGER, allowNull: true }, { transaction });
}
