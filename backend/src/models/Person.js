import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

export default sequelize.define('Person', {
  name: { type: DataTypes.STRING(255), allowNull: false },
  phone: DataTypes.STRING(30),
  emergencyName: DataTypes.STRING(255),
  emergencyPhone: DataTypes.STRING(30),
  cpf: DataTypes.STRING(14),
  rg: DataTypes.STRING(30),
  birthDate: DataTypes.DATEONLY,
}, { tableName: 'People' });
