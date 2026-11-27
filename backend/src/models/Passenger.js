import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';
export default sequelize.define('Passenger', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  tripId: { type: DataTypes.INTEGER, allowNull: false }, seatNumber: { type: DataTypes.INTEGER, allowNull: false },
  name: { type: DataTypes.STRING(255), allowNull: false }, phone: { type: DataTypes.STRING(30), allowNull: true },
  emergencyName: { type: DataTypes.STRING(255), allowNull: true }, emergencyPhone: { type: DataTypes.STRING(30), allowNull: true },
  amountDue: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
}, { tableName: 'Passengers' });
