import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

export default sequelize.define('Room', {
  tripId: { type: DataTypes.INTEGER, allowNull: false },
  label: DataTypes.STRING(100),
  number: DataTypes.STRING(30),
  floor: DataTypes.STRING(30),
  capacity: { type: DataTypes.INTEGER, allowNull: false },
  notes: DataTypes.TEXT,
}, { tableName: 'Rooms' });
