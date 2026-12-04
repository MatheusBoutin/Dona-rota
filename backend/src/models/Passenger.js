import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';
import Person from './Person.js';
const Passenger = sequelize.define('Passenger', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  personId: { type: DataTypes.INTEGER, allowNull: false },
  tripId: { type: DataTypes.INTEGER, allowNull: false }, seatNumber: { type: DataTypes.INTEGER, allowNull: false },
  name: { type: DataTypes.STRING(255), allowNull: false }, phone: { type: DataTypes.STRING(30), allowNull: true },
  emergencyName: { type: DataTypes.STRING(255), allowNull: true }, emergencyPhone: { type: DataTypes.STRING(30), allowNull: true },
  cpf: { type: DataTypes.STRING(14) },
  rg: { type: DataTypes.STRING(30) },
  birthDate: { type: DataTypes.DATEONLY },
  agreedAmount: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
  busAmount: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
  hotelAmount: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
  hotelRate: { type: DataTypes.STRING(12), allowNull: true },
  busUsesDefault: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  hotelUsesDefault: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  legacyTermsReviewed: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  busCourtesyNote: { type: DataTypes.STRING(500), allowNull: true },
  hotelCourtesyNote: { type: DataTypes.STRING(500), allowNull: true },
  roomId: { type: DataTypes.INTEGER, allowNull: true },
  lodgingOptOut: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  lodgingNotes: { type: DataTypes.TEXT },
  complimentary: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
}, { tableName: 'Passengers', paranoid: true });
Passenger.belongsTo(Person, { as: 'profile', foreignKey: 'personId' });
export default Passenger;
