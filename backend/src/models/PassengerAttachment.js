import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';
export default sequelize.define('PassengerAttachment', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true }, passengerId: { type: DataTypes.INTEGER, allowNull: false },
  filename: { type: DataTypes.STRING(255), allowNull: false }, mimeType: { type: DataTypes.STRING(30), allowNull: false },
  content: { type: DataTypes.BLOB('long'), allowNull: false },
}, { tableName: 'PassengerAttachments' });
