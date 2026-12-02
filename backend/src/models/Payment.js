import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

export default sequelize.define('Payment', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  passengerId: { type: DataTypes.INTEGER, allowNull: false },
  amount: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
  category: { type: DataTypes.STRING(10), allowNull: true },
  method: { type: DataTypes.STRING(20), allowNull: false },
  paidOn: { type: DataTypes.DATEONLY, allowNull: false },
  notes: { type: DataTypes.TEXT, allowNull: true },
  idempotencyKey: { type: DataTypes.UUID, allowNull: false },
  canceledAt: { type: DataTypes.DATE, allowNull: true },
}, { tableName: 'Payments' });
