import { DataTypes } from 'sequelize';

export async function up(query, transaction) {
  await query.addColumn('Passengers', 'cpf', { type: DataTypes.STRING(14) }, { transaction });
  await query.addColumn('Passengers', 'rg', { type: DataTypes.STRING(30) }, { transaction });
  await query.addColumn('Passengers', 'birthDate', { type: DataTypes.DATEONLY }, { transaction });
}
