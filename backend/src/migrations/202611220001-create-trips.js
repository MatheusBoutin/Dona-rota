import { DataTypes } from 'sequelize';

export async function up(queryInterface, transaction) {
  await queryInterface.createTable('Trips', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    destination: { type: DataTypes.STRING(255), allowNull: true },
    travelDate: { type: DataTypes.DATEONLY, allowNull: true },
    seatCapacity: { type: DataTypes.INTEGER, allowNull: true },
    fundraisingGoal: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
    createdAt: { type: DataTypes.DATE, allowNull: false },
    updatedAt: { type: DataTypes.DATE, allowNull: false },
    deletedAt: { type: DataTypes.DATE, allowNull: true },
  }, { transaction });
}
