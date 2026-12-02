import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

const Trip = sequelize.define('Trip', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  destination: { type: DataTypes.STRING(255), allowNull: true },
  travelDate: { type: DataTypes.DATEONLY, allowNull: true },
  seatCapacity: { type: DataTypes.INTEGER, allowNull: true },
  busType: { type: DataTypes.STRING(20), allowNull: true },
  lowerDeckSeats: { type: DataTypes.INTEGER, allowNull: true },
  upperDeckSeats: { type: DataTypes.INTEGER, allowNull: true },
  fundraisingGoal: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
  defaultPassengerAmount: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
}, { tableName: 'Trips', timestamps: true, paranoid: true });

export default Trip;
