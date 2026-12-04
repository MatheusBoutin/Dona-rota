import { Op, Transaction } from 'sequelize';
import sequelize from '../config/database.js';
import Trip from '../models/Trip.js';
import Passenger from '../models/Passenger.js';
import Payment from '../models/Payment.js';
import { cents, categoryAmounts, financeAttributes, passengerFinance } from '../services/financeService.js';
import { layoutService, singleBusLayout } from '../services/layoutService.js';
import { AppError } from '../services/tripService.js';
import { readLodging } from '../services/lodgingService.js';
import { readExpenses, expenseCategories } from '../services/expenseService.js';
import { personInclude, withPerson } from '../services/personService.js';

export const titles = {
  passengers: 'Lista de passageiros',
  map: 'Mapa do ônibus',
  finance: 'Relatório financeiro',
  pending: 'Pagamentos pendentes',
  history: 'Histórico de pagamentos',
  boarding: 'Lista de embarque',
  documents: 'Relatório de documentos',
  missing: 'Documentação pendente',
  lodging: 'Relação de quartos',
  closing: 'Fechamento financeiro',
};
const fields = { cpf: 'CPF', rg: 'RG', birthDate: 'Data de nascimento' };
const name = { label: 'Nome completo', width: 39 };
const seat = { label: 'Poltrona', width: 10 };
const index = { label: 'Nº', width: 7 };
const amount = label => ({ label, width: 21, money: true });
const collator = new Intl.Collator('pt-BR', { sensitivity: 'base' });
export const dateLabel = value => value ? value.split('-').reverse().join('/') : 'Não definida';
export const currency = cents => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
const financeTypes = ['finance', 'pending', 'history'];
const sum = (rows, key) => rows.reduce((total, row) => total + (row[key] ?? 0), 0);
export const financeScopes = { bus: 'Ônibus', hotel: 'Hotel', complete: 'Completo' };
const categories = Object.keys(categoryAmounts);
const metrics = ['expected', 'paid', 'balance'];
const metricColumns = ['Previsto', 'Recebido', 'Pendente'].map(amount);
const combined = entries => Object.fromEntries(metrics.map(key => [
  key, entries.every(entry => entry[key] == null) ? null : sum(entries, key),
]));
const totals = entries => metrics.map(key => sum(entries, key));
const values = entry => metrics.map(key => entry[key]);

function buildClosingReport(trip, { expenses, categories, totals }) {
  const balances = row => [row.contracted, row.paid, row.pending];
  const columns = ['Contratado', 'Pago', 'Pendente'].map(amount);
  return {
    title: titles.closing, destination: trip.destination || 'Destino ainda não definido',
    date: dateLabel(trip.travelDate), totals: [],
    sections: [
      { label: 'Resumo financeiro', columns: [{ label: 'Indicador', width: 44 }, amount('Valor')], rows: [
        ['Arrecadado dos passageiros', totals.received],
        ['Despesas contratadas', totals.contracted],
        ['Despesas pagas', totals.paid],
        ['Despesas pendentes', totals.pending],
        ['Saldo atual em caixa', totals.cash],
        ['Saldo após quitar as despesas', totals.projected],
      ] },
      { label: 'Despesas por categoria', columns: [{ label: 'Categoria', width: 30 }, ...columns],
        rows: categories.map(row => [expenseCategories[row.category], ...balances(row)]), footer: ['Total', ...balances(totals)] },
      { label: 'Despesas', columns: [{ label: 'Descrição', width: 40 }, { label: 'Categoria', width: 23 }, ...columns, { label: 'Situação', width: 20 }],
        rows: expenses.map(row => [row.description, expenseCategories[row.category], ...balances(row), row.status]),
        footer: ['Total', '', ...balances(totals), ''] },
    ],
  };
}

function financeReport(report, scope, financial, payments) {
  report.title += ' · ' + financeScopes[scope];
  const complete = scope === 'complete';
  if (complete) report.orientation = 'landscape';
  const active = complete ? categories : [scope];
  const byCategory = Object.fromEntries(active.map(category => [category, totals(financial.map(row => row[category]))]));
  const selected = financial.map(row => complete ? row : row[scope]);
  const total = totals(selected);
  const add = (label, columns, rows, footer) => report.sections.push({ label, columns, rows, footer });
  if (complete) {
    const breakdown = active.map(category => [financeScopes[category], ...byCategory[category]]);
    const legacy = totals(financial.map(row => row.legacy));
    if (legacy.some(Boolean)) breakdown.push(['Registros a regularizar', ...legacy]);
    add('Totais por categoria', [{ label: 'Categoria', width: 30 }, ...metricColumns], breakdown, ['Total consolidado', ...total]);
    add('Pagamentos por passageiro', [name, seat, amount('Previsto ônibus'), amount('Recebido ônibus'),
      amount('Previsto hotel'), amount('Recebido hotel'), amount('Total previsto'), amount('Total recebido'), amount('Saldo pendente')],
    financial.map((row, i) => [row.name, row.seat, row.bus.expected, row.bus.paid, row.hotel.expected, row.hotel.paid, ...values(selected[i])]),
    ['Total', '', ...byCategory.bus.slice(0, 2), ...byCategory.hotel.slice(0, 2), ...total]);
  } else {
    add('Pagamentos por passageiro', [name, seat, ...metricColumns, { label: 'Situação', width: 21 }],
      financial.map(row => [row.name, row.seat, ...values(row[scope]), row[scope].status]), ['Total', '', ...total, '']);
  }

  const excess = financial.flatMap(row => (complete ? [...categories, 'legacy'] : active)
    .filter(key => row[key].excess > 0)
    .map(key => [row.name, row.seat, financeScopes[key] || 'A regularizar', row[key].excess]));
  if (excess.length) add('Valores recebidos excedentes', [name, seat, { label: 'Origem', width: 21 }, amount('Excedente')], excess);

  function methodsTable(label, included) {
    const methods = new Map();
    for (const payment of included) {
      if (!payment.canceledAt) methods.set(payment.method, (methods.get(payment.method) || 0) + cents(payment.amount));
    }
    const rows = [...methods].sort((a, b) => collator.compare(a[0], b[0]));
    add(label, [{ label: 'Forma de pagamento', width: 30 }, amount('Recebido')], rows, ['Total', sum(rows, 1)]);
  }
  methodsTable('Totais por forma de pagamento', payments.filter(payment => active.includes(payment.category)));
  if (complete) {
    const unclassified = payments.filter(payment => payment.category == null && !payment.canceledAt);
    if (unclassified.length) methodsTable('Recebidos sem categoria', unclassified);
  }
}

export function buildReport(type, sort, trip, passengers, payments = [], layout = null, scope = 'complete', lodging = null) {
  const sorted = [...passengers].sort((a, b) =>
    (sort === 'name' ? collator.compare(a.name, b.name) : 0) || a.seatNumber - b.seatNumber || a.id - b.id);
  const report = {
    title: titles[type], destination: trip.destination || 'Destino ainda não definido',
    date: dateLabel(trip.travelDate), totals: [], sections: [],
  };
  const section = (columns, rows, label) => report.sections.push({ columns, rows, label });
  const count = (label, value) => report.totals.push({ label, value });
  const totalMoney = (label, value) => report.totals.push({ label, value, money: true });

  switch (type) {
    case 'lodging': {
      const { rooms, includePreferences } = lodging;
      const labels = new Map(rooms.map(room => [
        room.id, room.number ? 'Quarto ' + room.number : room.label || 'Quarto ' + String(room.id).padStart(2, '0'),
      ]));
      const counts = new Map();
      for (const label of labels.values()) counts.set(label, (counts.get(label) || 0) + 1);
      for (const [id, label] of labels) if (counts.get(label) > 1) labels.set(id, label + ' · Ref. ' + id);
      const guests = sorted.filter(person => labels.has(person.roomId));
      const waiting = sorted.filter(person => person.roomId == null && !person.lodgingOptOut);
      const optedOut = sorted.filter(person => person.lodgingOptOut);
      const note = value => value?.replace(/\s+/g, ' ').trim() || '';
      const roomColumn = { label: 'Quarto', width: 23 };
      const preferences = includePreferences ? [{ label: 'Observações de hospedagem', width: 35 }] : [];
      const passengerCells = person => [person.name, ...(includePreferences ? [note(person.lodgingNotes)] : [])];
      count('Quartos', rooms.length);
      count('Hóspedes', guests.length);
      count('Vagas livres', rooms.reduce((total, room) => total + room.capacity, 0) - guests.length);
      count('Aguardando quarto', waiting.length);
      count('Não utilizará hotel', optedOut.length);
      section([roomColumn, { label: 'Andar', width: 12 }, { label: 'Capacidade', width: 14 }, { label: 'Observações do quarto', width: 44 }],
        rooms.map(room => [labels.get(room.id), room.floor || '', room.capacity, note(room.notes)]), 'Quartos');
      section([roomColumn, name, ...preferences],
        guests.sort((a, b) => a.roomId - b.roomId).map(person => [labels.get(person.roomId), ...passengerCells(person)]), 'Hóspedes por quarto');
      section([name, ...preferences], waiting.map(passengerCells), 'Aguardando quarto');
      section([name, ...preferences], optedOut.map(passengerCells), 'Não utilizará hotel');
      break;
    }
    case 'passengers':
      count('Total de passageiros', sorted.length);
      section([index, name, seat], sorted.map((p, i) => [i + 1, p.name, p.seatNumber]));
      break;
    case 'map':
      count('Total de passageiros', sorted.length);
      report.map = singleBusLayout(layout);
      report.namesBySeat = new Map(sorted.map(p => [p.seatNumber, p.name]));
      break;
    case 'boarding':
      count('Total de passageiros', sorted.length);
      section([name, seat, { label: 'Conferência', width: 19 }], sorted.map(p => [p.name, p.seatNumber, '']));
      break;
    case 'documents':
      count('Total de passageiros', sorted.length);
      section([index, name, { label: 'CPF', width: 18 }, { label: 'RG', width: 24 }, { label: 'Nascimento', width: 17 }, seat],
        sorted.map((p, i) => [i + 1, p.name, p.cpf || 'Não informado', p.rg || 'Não informado', p.birthDate ? dateLabel(p.birthDate) : 'Não informada', p.seatNumber]));
      break;
    case 'missing': {
      const rows = sorted.map(p => [p.name, p.seatNumber, Object.keys(fields).filter(key => !p[key]).map(key => fields[key]).join(', ')]).filter(row => row[2]);
      count('Passageiros com pendências', rows.length);
      section([name, seat, { label: 'Campos a preencher', width: 35 }], rows);
      break;
    }
    default: {
      const byPassenger = new Map();
      for (const payment of payments) {
        if (!byPassenger.has(payment.passengerId)) byPassenger.set(payment.passengerId, []);
        byPassenger.get(payment.passengerId).push(payment);
      }
      const financial = sorted.map(p => {
        const records = byPassenger.get(p.id) || [];
        const finance = passengerFinance(p, records);
        const entry = (detail, includeTerms = true) => ({
          expected: includeTerms ? detail.complimentary ? 0 : cents(detail.agreedAmount, { optional: true }) : null,
          paid: cents(detail.totalPaid), balance: includeTerms ? cents(detail.balance, { optional: true }) : null,
          status: detail.status, excess: includeTerms ? cents(detail.excess) : 0,
        });
        const bus = entry(finance.bus), hotel = entry(finance.hotel), legacy = entry(finance.legacy, finance.usesLegacyTerms);
        return { name: p.name, seat: p.seatNumber, ...combined([bus, hotel, legacy]), bus, hotel, legacy };
      });
      if (type === 'finance') {
        financeReport(report, scope, financial, payments);
      } else if (type === 'pending') {
        const pending = financial.filter(p => p.balance > 0);
        count('Passageiros com saldo devedor', pending.length);
        totalMoney('Saldo devedor', sum(pending, 'balance'));
        section([name, amount('Valor total'), amount('Valor pago'), amount('Saldo devedor')], pending.map(p => [p.name, p.expected, p.paid, p.balance]));
      } else {
        const names = new Map(sorted.map(p => [p.id, p.name]));
        count('Registros de pagamento', payments.length);
        totalMoney('Total recebido', sum(financial, 'paid'));
        section([name, amount('Valor'), { label: 'Data', width: 15 }, { label: 'Forma de pagamento', width: 22 }, { label: 'Situação', width: 14 }],
          [...payments].sort((a, b) => b.paidOn.localeCompare(a.paidOn) || b.id - a.id)
            .map(p => [names.get(p.passengerId), cents(p.amount), dateLabel(p.paidOn), p.method, p.canceledAt ? 'Cancelado' : 'Recebido']));
      }
    }
  }
  return report;
}

export async function loadReport(tripId, type, sort, scope = 'complete', includePreferences = false) {
  if (!/^[1-9]\d*$/.test(tripId) || !Object.hasOwn(titles, type) || !['name', 'seat'].includes(sort)) {
    throw new AppError(400, 'INVALID_REPORT', 'Confira o relatório e a ordenação.');
  }
  if (type === 'finance' && (typeof scope !== 'string' || !Object.hasOwn(financeScopes, scope))) {
    throw new AppError(400, 'INVALID_FINANCE_SCOPE', 'Escolha Ônibus, Hotel ou Completo.');
  }
  return sequelize.transaction({ isolationLevel: Transaction.ISOLATION_LEVELS.REPEATABLE_READ }, async transaction => {
    const trip = await Trip.findByPk(tripId, { transaction });
    if (!trip) throw new AppError(404, 'TRIP_NOT_FOUND', 'Viagem não encontrada.');
    if (type === 'closing') return buildClosingReport(trip, await readExpenses(trip.id, transaction));
    if (type === 'lodging') {
      const { rooms, passengers } = await readLodging(trip.id, transaction, includePreferences);
      return buildReport(type, 'name', trip, passengers, [], null, scope, { rooms, includePreferences });
    }
    const attributes = ['id', 'seatNumber'];
    const personal = ['name', ...(['documents', 'missing'].includes(type) ? Object.keys(fields) : [])];
    if (financeTypes.includes(type)) attributes.push(...financeAttributes);
    const passengers = (await Passenger.findAll({
      attributes, include: personInclude(personal), where: { tripId }, paranoid: type !== 'history', transaction,
    })).map(withPerson);
    const payments = financeTypes.includes(type) && passengers.length
      ? await Payment.findAll({ where: { passengerId: { [Op.in]: passengers.map(p => p.id) } }, transaction })
      : [];
    const layout = type === 'map' ? await layoutService.get(tripId, { transaction, persist: false }) : null;
    return buildReport(type, sort, trip, passengers, payments, layout, scope);
  });
}
