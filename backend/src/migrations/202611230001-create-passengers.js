import { DataTypes } from 'sequelize';
export async function up(qi, transaction) {
  await qi.createTable('Passengers', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    tripId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Trips', key: 'id' }, onDelete: 'CASCADE' },
    seatNumber: { type: DataTypes.INTEGER, allowNull: false },
    name: { type: DataTypes.STRING(255), allowNull: false }, phone: { type: DataTypes.STRING(30), allowNull: false },
    emergencyName: { type: DataTypes.STRING(255), allowNull: false }, emergencyPhone: { type: DataTypes.STRING(30), allowNull: false },
    amountDue: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    createdAt: { type: DataTypes.DATE, allowNull: false }, updatedAt: { type: DataTypes.DATE, allowNull: false },
  }, { transaction });
  await qi.addIndex('Passengers', ['tripId', 'seatNumber'], { unique: true, name: 'passengers_trip_seat_unique', transaction });
  await qi.sequelize.query('ALTER TABLE "Passengers" ADD CONSTRAINT passengers_seat_positive CHECK ("seatNumber" > 0)', { transaction });
  await qi.createTable('PassengerAttachments', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    passengerId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Passengers', key: 'id' }, onDelete: 'CASCADE' },
    filename: { type: DataTypes.STRING(255), allowNull: false }, mimeType: { type: DataTypes.STRING(30), allowNull: false },
    content: { type: DataTypes.BLOB('long'), allowNull: false },
    createdAt: { type: DataTypes.DATE, allowNull: false }, updatedAt: { type: DataTypes.DATE, allowNull: false },
  }, { transaction });
}
