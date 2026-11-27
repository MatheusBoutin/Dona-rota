import { DataTypes } from 'sequelize';
export async function up(qi, transaction) {
  await qi.createTable('BusTemplates', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    name: { type: DataTypes.STRING(120), allowNull: false },
    floors: { type: DataTypes.INTEGER, allowNull: false },
    createdAt: { type: DataTypes.DATE, allowNull: false }, updatedAt: { type: DataTypes.DATE, allowNull: false },
  }, { transaction });
  await qi.createTable('BusTemplateItems', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    templateId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'BusTemplates', key: 'id' }, onDelete: 'CASCADE' },
    type: { type: DataTypes.STRING(30), allowNull: false }, floor: { type: DataTypes.INTEGER, allowNull: false },
    x: { type: DataTypes.INTEGER, allowNull: false }, y: { type: DataTypes.INTEGER, allowNull: false },
    number: { type: DataTypes.INTEGER, allowNull: true },
    createdAt: { type: DataTypes.DATE, allowNull: false }, updatedAt: { type: DataTypes.DATE, allowNull: false },
  }, { transaction });
  await qi.addIndex('BusTemplateItems', ['templateId', 'floor', 'x', 'y'], { unique: true, transaction });
  await qi.addIndex('BusTemplateItems', ['templateId', 'number'], { unique: true, transaction });
  await qi.createTable('TripBusLayouts', {
    tripId: { type: DataTypes.INTEGER, primaryKey: true, references: { model: 'Trips', key: 'id' }, onDelete: 'CASCADE' },
    templateId: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'BusTemplates', key: 'id' }, onDelete: 'SET NULL' },
    layout: { type: DataTypes.JSONB, allowNull: false },
    createdAt: { type: DataTypes.DATE, allowNull: false }, updatedAt: { type: DataTypes.DATE, allowNull: false },
  }, { transaction });
}
