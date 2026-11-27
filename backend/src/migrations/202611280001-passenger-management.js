import { DataTypes } from 'sequelize';

export async function up(qi, transaction) {
  await qi.changeColumn('Passengers', 'seatNumber', { type: DataTypes.INTEGER, allowNull: true }, { transaction });
  for (const column of ['phone', 'emergencyName', 'emergencyPhone']) {
    await qi.changeColumn('Passengers', column, { type: DataTypes.STRING(column === 'emergencyName' ? 255 : 30), allowNull: true }, { transaction });
  }
  await qi.createTable('SeatStates', {
    tripId: { type: DataTypes.INTEGER, primaryKey: true, references: { model: 'Trips', key: 'id' }, onDelete: 'CASCADE' },
    seatNumber: { type: DataTypes.INTEGER, primaryKey: true },
    status: { type: DataTypes.STRING(10), allowNull: false },
    updatedAt: { type: DataTypes.DATE, allowNull: false },
  }, { transaction });
  await qi.createTable('PassengerMoves', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    tripId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Trips', key: 'id' }, onDelete: 'CASCADE' },
    passengerId: { type: DataTypes.INTEGER, allowNull: false },
    otherPassengerId: { type: DataTypes.INTEGER, allowNull: true },
    fromSeat: { type: DataTypes.INTEGER, allowNull: true },
    toSeat: { type: DataTypes.INTEGER, allowNull: true },
    createdAt: { type: DataTypes.DATE, allowNull: false },
  }, { transaction });
}
