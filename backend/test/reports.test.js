import 'dotenv/config';
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomInt, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { inflateSync } from 'node:zlib';
import ExcelJS from 'exceljs';
import app from '../app.js';
import sequelize from '../src/config/database.js';
import { buildReport, loadReport, titles } from '../src/reports/reportData.js';
import { excelReport, pdfReport } from '../src/reports/reportFiles.js';
import { tripService } from '../src/services/tripService.js';
import { passengerService, validatePassenger } from '../src/services/passengerService.js';
import { financeService } from '../src/services/financeService.js';
import { lodgingService } from '../src/services/lodgingService.js';
import { doubleDecker64 } from '../src/services/layoutService.js';

const trip = { destination: 'Porto Seguro', travelDate: '2026-12-02' };
const passengers = [
  { id: 1, name: 'Álvaro Lima', seatNumber: 49, cpf: '00100200304', rg: '00123456', birthDate: '1980-03-05', agreedAmount: '120.00' },
  { id: 2, name: 'Beatriz Alves', seatNumber: 1, rg: '00005', agreedAmount: '80.50' },
  { id: 3, name: 'Caio Lima', seatNumber: 2, agreedAmount: null, complimentary: true },
  { id: 4, name: 'Daniela Lima', seatNumber: 3, agreedAmount: null },
];
const payments = [
  { id: 1, passengerId: 1, method: 'PIX', amount: '35.10', paidOn: '2026-11-20' },
  { id: 2, passengerId: 1, method: 'Dinheiro', amount: '14.90', paidOn: '2026-11-21' },
  { id: 3, passengerId: 2, method: 'PIX', amount: '80.50', paidOn: '2026-11-23' },
  { id: 4, passengerId: 2, method: 'PIX', amount: '30.00', paidOn: '2026-11-22', canceledAt: new Date() },
];
const data = (type, sort = 'seat') => buildReport(type, sort, trip, passengers, payments, doubleDecker64());

function pdfPages(buffer) {
  const raw = buffer.toString('latin1');
  assert.match(raw, /^%PDF-/);
  assert.match(raw, /\/MediaBox \[0 0 (595\.28 841\.89|841\.89 595\.28)\]/);
  const pages = [...raw.matchAll(/\/Type \/Page\s[\s\S]*?\/Contents (\d+) 0 R/g)];
  return pages.map(([, id]) => {
    const streamStart = raw.indexOf('stream\n', raw.indexOf('\n' + id + ' 0 obj\n')) + 7;
    const streamEnd = raw.indexOf('\nendstream', streamStart);
    const instructions = inflateSync(buffer.subarray(streamStart, streamEnd)).toString();
    return [...instructions.matchAll(/\[([^\]]+)\] TJ/g)].map(([, line]) =>
      [...line.matchAll(/<([a-f\d]+)>/gi)].map(([, hex]) => Buffer.from(hex, 'hex').toString('latin1')).join('')).join('\n');
  });
}

test('ordena passageiros, numera linhas e restringe documentos às tabelas necessárias', () => {
  assert.deepEqual(data('passengers').sections[0].rows[0], [1, 'Beatriz Alves', 1]);
  assert.deepEqual(data('passengers', 'name').sections[0].rows[0], [1, 'Álvaro Lima', 49]);
  assert.deepEqual(data('passengers').totals.map(t => t.value), [4]);
  assert.deepEqual(data('documents', 'name').sections[0].rows[0], [1, 'Álvaro Lima', '00100200304', '00123456', '05/03/1980', 49]);
  assert.deepEqual(data('documents').sections[0].rows[0], [1, 'Beatriz Alves', 'Não informado', '00005', 'Não informada', 1]);
  assert.deepEqual(data('missing').sections[0].rows[0], ['Beatriz Alves', 1, 'CPF, Data de nascimento']);
  assert.equal(data('missing').totals[0].value, 3);
  assert.deepEqual(data('boarding').sections[0].rows[0], ['Beatriz Alves', 1, '']);
  for (const type of ['passengers', 'map', 'finance', 'pending', 'history', 'boarding', 'missing']) {
    assert.doesNotMatch(JSON.stringify(data(type)), /00100200304|00123456/);
  }
});

test('totaliza pagamentos antigos em separado e preserva pendências e histórico', () => {
  const report = data('finance');
  assert.deepEqual(report.sections[0].footer, ['Total consolidado', 20050, 13050, 7000]);
  assert.deepEqual(report.sections.at(-1).rows, [['Dinheiro', 1490], ['PIX', 11560]]);
  assert.deepEqual(data('pending').sections[0].rows, [['Álvaro Lima', 12000, 5000, 7000]]);
  assert.deepEqual(data('history').sections[0].rows.map(row => [row[2], row[4]]), [
    ['23/11/2026', 'Recebido'], ['22/11/2026', 'Cancelado'], ['21/11/2026', 'Recebido'], ['20/11/2026', 'Recebido'],
  ]);
});

test('gera PDF A4 com mapa único, paginação e cabeçalhos repetidos', async () => {
  const longName = 'Albuquerque '.repeat(20) + 'Silveira';
  const many = Array.from({ length: 68 }, (_, i) => ({ id: i, seatNumber: i + 1, name: longName }));
  const pages = pdfPages(await pdfReport(buildReport('documents', 'seat', trip, many)));
  assert.ok(pages.length > 2);
  pages.forEach((text, i) => {
    assert.match(text, /Nome completo/);
    assert.ok(text.includes('Página ' + (i + 1) + ' de ' + pages.length));
  });
  assert.equal(pages.join('\n').match(/Silveira/g).length, 68);
  const map = pdfPages(await pdfReport(data('map'))).join('\n');
  assert.doesNotMatch(map, /Piso inferior|Piso superior/);
  for (const label of ['Disposição das poltronas', 'Álvaro Lima', 'Beatriz Alves']) assert.ok(map.includes(label), label);
});

test('gera XLSX legível, preserva documentos textuais e mantém valores numéricos', async () => {
  for (const type of Object.keys(titles).filter(type => !['map', 'lodging', 'closing'].includes(type))) {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await excelReport(data(type, 'name')));
    const [sheet] = workbook.worksheets;
    assert.equal(sheet.getCell('A1').value, 'Dona Rota');
    assert.equal(sheet.getCell('A2').value, type === 'finance' ? titles[type] + ' · Completo' : titles[type]);
    const first = sheet.getRow(sheet.views[0].ySplit + 1);
    if (type === 'documents') {
      assert.deepEqual(first.values.slice(1), [1, 'Álvaro Lima', '00100200304', '00123456', '05/03/1980', 49]);
    }
  }
});

test('valida e preserva documentos opcionais, inclusive valores começando em zero', () => {
  assert.equal(Object.hasOwn(validatePassenger({ name: 'Ana' }), 'cpf'), false);
  assert.equal(validatePassenger({ name: 'Ana', cpf: ' 00123456789 ', rg: '00001-x', birthDate: '1980-02-29' }).cpf, '00123456789');
  assert.equal(validatePassenger({ name: 'Ana', cpf: '' }).cpf, null);
  for (const fields of [{ cpf: 12345678901 }, { rg: 'sem número' }, { birthDate: '2024-02-31' }]) {
    assert.throws(() => validatePassenger({ name: 'Ana', ...fields }), { code: 'VALIDATION_ERROR' });
  }
});

test('relatórios aceitam requisições diretas e rejeitam formato e ordenação inválidos', async () => {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api/trips/1';
  try {
    const response = await fetch(base + '/reports/documents/pdf?sort=other');
    assert.equal(response.status, 400);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal((await fetch(base + '/reports/map/xlsx')).status, 400);
    assert.equal((await fetch(base + '/reports/passengers/pdf?sort=other')).status, 400);
    assert.equal((await fetch(base + '/reports/finance/pdf?scope=other')).status, 400);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('PDF e Excel consultam os quartos atuais a cada geração', { skip: process.env.RUN_DB_INTEGRATION !== '1' }, async () => {
  const trip = await tripService.create({ destination: 'Serra Negra', seatCapacity: 40 });
  const guests = await Promise.all(['Luísa Borges', 'Ana Mendes', 'Paulo Alves'].map((name, i) =>
    passengerService.create(trip.id, i + 1, { name })));
  const { rooms: [first] } = await lodgingService.saveRoom(trip.id, null, { number: '101', floor: '1', capacity: 1, notes: 'Nota antiga' });
  await lodgingService.move(trip.id, guests[0].id, { fromRoomId: null, roomId: first.id });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api/trips/' + trip.id + '/reports/lodging/';
  async function exports() {
    const [pdf, xlsx] = await Promise.all(['pdf', 'xlsx'].map(format => fetch(base + format)));
    for (const response of [pdf, xlsx]) {
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'no-store');
    }
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await xlsx.arrayBuffer());
    return { text: pdfPages(Buffer.from(await pdf.arrayBuffer())).join('\n'), book };
  }
  try {
    const before = await exports();
    assert.match(before.text, /Quarto 101/);
    assert.match(before.text, /Nota antiga/);
    assert.deepEqual(before.book.getWorksheet('Quartos').lastRow.values.slice(1), ['Quarto 101', '1', 1, 'Nota antiga']);

    const { rooms: [, second] } = await lodgingService.saveRoom(trip.id, null, { number: '201', capacity: 2 });
    await lodgingService.move(trip.id, guests[0].id, { fromRoomId: first.id, roomId: second.id });
    await lodgingService.move(trip.id, guests[1].id, { fromRoomId: null, roomId: second.id });
    await lodgingService.move(trip.id, guests[0].id, { fromRoomId: second.id, roomId: null });
    await lodgingService.updatePreferences(trip.id, guests[2].id, { lodgingOptOut: true });
    await lodgingService.deleteRoom(trip.id, first.id);
    await lodgingService.saveRoom(trip.id, second.id, { number: '202', floor: 'Segundo', capacity: 4, notes: 'Nota revisada' });
    const after = await exports();
    for (const value of ['Quarto 202', 'Segundo', 'Nota revisada', 'Ana Mendes', 'Luísa Borges', 'Paulo Alves', 'Aguardando quarto', 'Não utilizará hotel', 'Vagas livres  3']) {
      assert.ok(after.text.includes(value), value);
    }
    assert.doesNotMatch(after.text, /Quarto 101|Quarto 201|Nota antiga/);
    for (const [name, row] of [
      ['Quartos', ['Quarto 202', 'Segundo', 4, 'Nota revisada']],
      ['Hóspedes por quarto', ['Quarto 202', 'Ana Mendes']],
      ['Aguardando quarto', ['Luísa Borges']],
      ['Não utilizará hotel', ['Paulo Alves']],
    ]) {
      const sheet = after.book.getWorksheet(name);
      assert.equal(sheet.lastRow.number, sheet.views[0].ySplit + 1);
      assert.deepEqual(sheet.lastRow.values.slice(1), row);
    }
    assert.deepEqual([5, 6, 7].map(row => after.book.getWorksheet('Quartos').getCell(row, 4).value), [1, 1, 3]);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('PostgreSQL alimenta relatórios da viagem selecionada e preserva documentos no cadastro', { skip: process.env.RUN_DB_INTEGRATION !== '1' }, async () => {
  const first = await tripService.create({ destination: 'Relatórios', seatCapacity: 40 });
  const other = await tripService.create({ destination: 'Outra viagem', seatCapacity: 40 });
  try {
    const cpf = '00' + String(randomInt(10 ** 8, 10 ** 9));
    const p = await passengerService.create(first.id, 1, { name: 'Passageiro', cpf, rg: '00012' });
    await passengerService.create(other.id, 1, { name: 'Outra pessoa' });
    assert.equal(Object.hasOwn(p, 'cpf'), false);
    assert.equal((await passengerService.documents(first.id, p.id)).cpf, cpf);
    await passengerService.update(first.id, p.id, { name: 'Passageiro' });
    assert.equal((await passengerService.documents(first.id, p.id)).rg, '00012');
    await financeService.setTerms(first.id, p.id, { agreedAmount: '100.00', complimentary: false });
    await financeService.register(first.id, p.id, { amount: '25.00', paidOn: '2026-11-20', method: 'PIX', idempotencyKey: randomUUID() });
    const terms = { agreedAmount: '55.50', complimentary: false,
      confirmation: { agreedAmount: null, totalPaid: '0.00', legacyPaid: '25.00', status: 'Sem valor definido' } };
    await financeService.setTerms(first.id, p.id, terms, 'bus');
    await financeService.setTerms(first.id, p.id, { ...terms, agreedAmount: '30.00',
      confirmation: { ...terms.confirmation, rate: 'full', roomId: null, referenceAmount: null } }, 'hotel');
    const busPayment = { amount: '5.00', paidOn: '2026-11-21', method: 'PIX', idempotencyKey: randomUUID() };
    const bus = await financeService.register(first.id, p.id, busPayment, 'bus');
    assert.equal(bus.balance, '50.50');
    await assert.rejects(financeService.register(first.id, p.id, busPayment, 'hotel'), { code: 'DUPLICATE_REQUEST' });
    await assert.rejects(financeService.cancel(first.id, p.id, bus.payments[0].id, 'hotel'), { code: 'PAYMENT_NOT_FOUND' });
    assert.equal((await financeService.get(first.id, p.id, 'hotel')).totalPaid, '0.00');
    const report = await loadReport(String(first.id), 'finance', 'seat');
    assert.deepEqual(report.sections[0].footer, ['Total consolidado', 8550, 3000, 8050]);
    assert.deepEqual(report.sections.at(-1).footer, ['Total', 2500]);
    assert.deepEqual((await loadReport(String(first.id), 'passengers', 'seat')).sections[0].rows, [[1, 'Passageiro', 1]]);
    assert.equal((await loadReport(String(first.id), 'map', 'seat')).map.items.length, 40);
    const { payments: [payment] } = await financeService.get(first.id, p.id);
    await financeService.cancel(first.id, p.id, payment.id);
    await financeService.cancel(first.id, p.id, bus.payments[0].id, 'bus');
    await passengerService.remove(first.id, p.id);
    assert.deepEqual((await loadReport(String(first.id), 'history', 'seat')).sections[0].rows,
      [['Passageiro', 500, '21/11/2026', 'PIX', 'Cancelado'], ['Passageiro', 2500, '20/11/2026', 'PIX', 'Cancelado']]);
    assert.equal((await loadReport(String(first.id), 'passengers', 'seat')).totals[0].value, 0);
  } finally {
    await sequelize.close();
  }
});

test('exporta ônibus, hotel e consolidado com valores individuais e totais numéricos', async () => {
  const people = [
    { ...passengers[0], busAmount: '90.00', hotelAmount: '45.00' },
    { ...passengers[1], busAmount: '100.00', hotelAmount: '90.00' },
    { ...passengers[2], busAmount: '0.00' },
  ];
  const entries = [
    { ...payments[0], category: 'bus' },
    { ...payments[1], category: 'hotel' },
    { ...payments[2], category: 'hotel' },
    { ...payments[3], category: 'hotel' },
    { ...payments[1], id: 9, amount: '99.00' },
  ];
  const cases = [
    ['bus', ['Álvaro Lima', 49, 9000, 3510, 5490, 'Parcial'], ['Total', '', 19000, 3510, 15490, ''], [['PIX', 3510]]],
    ['hotel', ['Álvaro Lima', 49, 4500, 1490, 3010, 'Parcial'], ['Total', '', 13500, 9540, 3960, ''], [['Dinheiro', 1490], ['PIX', 8050]]],
    ['complete', ['Álvaro Lima', 49, 9000, 3510, 4500, 1490, 13500, 14900, 8500], ['Total', '', 19000, 3510, 13500, 9540, 32500, 22950, 19450], [['Dinheiro', 1490], ['PIX', 11560]]],
  ];
  for (const [scope, expectedRow, expectedFooter, methods] of cases) {
    const report = buildReport('finance', 'name', trip, people, entries, null, scope);
    const detail = report.sections.find(section => section.label === 'Pagamentos por passageiro');
    assert.deepEqual(detail.rows[0], expectedRow);
    assert.deepEqual(detail.footer, expectedFooter);
    assert.deepEqual(report.sections.find(section => section.label === 'Totais por forma de pagamento').rows, methods);
    const pdf = await pdfReport(report);
    assert.ok(pdf.toString('latin1').includes(scope === 'complete' ? '/MediaBox [0 0 841.89 595.28]' : '/MediaBox [0 0 595.28 841.89]'));
    const contents = pdfPages(pdf).join('\n');
    assert.match(contents, /Álvaro Lima/);
    assert.match(contents, /\bTotal\b/);
    assert.equal(contents.includes('Recebidos sem categoria'), scope === 'complete');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await excelReport(report));
    const sheet = workbook.getWorksheet('Pagamentos por passageiro');
    const value = (cell, column) => detail.columns[column].money ? cell / 100 : cell;
    assert.deepEqual(sheet.getRow(sheet.views[0].ySplit + 1).values.slice(1), expectedRow.map(value));
    assert.deepEqual(sheet.lastRow.values.slice(1), expectedFooter.map(value));
    assert.equal(workbook.getWorksheet('Formas de pagamento').lastRow.getCell(2).value, methods.reduce((sum, [, amount]) => sum + amount, 0) / 100);
    if (scope === 'complete') assert.equal(workbook.getWorksheet('Recebidos sem categoria').lastRow.getCell(2).value, 99);
  }
});
