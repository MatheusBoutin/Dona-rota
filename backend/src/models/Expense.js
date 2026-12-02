import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

export const Expense = sequelize.define('Expense', {
  tripId: { type: DataTypes.INTEGER, allowNull: false },
  description: { type: DataTypes.STRING(255), allowNull: false },
  category: { type: DataTypes.STRING(20), allowNull: false },
  amount: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
  dueOn: DataTypes.DATEONLY,
  notes: DataTypes.TEXT,
  idempotencyKey: { type: DataTypes.UUID, allowNull: false },
}, { tableName: 'Expenses', paranoid: true });

export const ExpensePayment = sequelize.define('ExpensePayment', {
  expenseId: { type: DataTypes.INTEGER, allowNull: false },
  amount: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
  paidOn: { type: DataTypes.DATEONLY, allowNull: false },
  idempotencyKey: { type: DataTypes.UUID, allowNull: false },
}, { tableName: 'ExpensePayments' });
