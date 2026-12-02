import { DataTypes } from 'sequelize';

export async function up(qi, transaction) {
  const key = { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true };
  const date = { type: DataTypes.DATE, allowNull: false };
  const amount = { type: DataTypes.DECIMAL(12, 2), allowNull: false };
  await qi.createTable('Expenses', {
    id: key,
    tripId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Trips', key: 'id' } },
    description: { type: DataTypes.STRING(255), allowNull: false },
    category: { type: DataTypes.STRING(20), allowNull: false },
    amount,
    dueOn: { type: DataTypes.DATEONLY },
    notes: { type: DataTypes.TEXT },
    idempotencyKey: { type: DataTypes.UUID, allowNull: false },
    createdAt: date,
    updatedAt: date,
    deletedAt: { type: DataTypes.DATE },
  }, { transaction });
  await qi.createTable('ExpensePayments', {
    id: key,
    expenseId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Expenses', key: 'id' } },
    amount,
    paidOn: { type: DataTypes.DATEONLY, allowNull: false },
    idempotencyKey: { type: DataTypes.UUID, allowNull: false },
    createdAt: date,
    updatedAt: date,
  }, { transaction });
  await qi.addIndex('Expenses', ['tripId', 'idempotencyKey'], { unique: true, transaction });
  await qi.addIndex('ExpensePayments', ['expenseId', 'idempotencyKey'], { unique: true, transaction });
  await qi.sequelize.query(`
    ALTER TABLE "Expenses" ADD CHECK (amount > 0), ADD CHECK (category IN ('bus', 'hotel', 'food', 'other'));
    ALTER TABLE "ExpensePayments" ADD CHECK (amount > 0);
  `, { transaction });
}
