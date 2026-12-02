import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import { currency } from './reportData.js';

const green = '#285b3f';
const dark = '#19382a';
const light = '#e6f0e9';
const empty = 'Nenhum registro.';
const displayTotal = ({ label, value, money }) => label + '  ' + (money ? currency(value) : value);
const structures = {
  aisle: 'Corredor', stairs: 'Escada', toilet: 'Toalete', fridge: 'Geladeira',
  driver: 'Cabine do motorista', driverBed: 'Cama do motorista', luggage: 'Bagageiro',
  entrance: 'Entrada', empty: 'Área livre',
};

export function pdfReport(report) {
  const pdf = new PDFDocument({ size: 'A4', layout: report.orientation || 'portrait', margin: 36, bufferPages: true, autoFirstPage: false,
    info: { Title: report.title, Author: 'Dona Rota' } });
  const chunks = [];
  const result = new Promise((resolve, reject) => {
    pdf.on('data', chunk => chunks.push(chunk));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);
  });
  const left = 36;
  let y, width, bottom;

  function font(size, bold = false) {
    return pdf.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor(dark);
  }
  function line(value, size, bold = false) {
    font(size, bold).text(value, left, y, { width });
    y = pdf.y + 4;
  }
  function page() {
    pdf.addPage();
    width = pdf.page.width - 2 * left;
    bottom = pdf.page.height - 57;
    y = 32;
    line('DONA ROTA', 11, true);
    line(report.title, 22, true);
    line(report.destination + '  |  Data da viagem: ' + report.date, 11);
    for (const total of report.totals) line(displayTotal(total), 10, true);
    y += 6;
  }

  function table({ label, columns, rows, footer }) {
    const dense = columns.length > 7;
    const size = dense ? 9 : 10;
    const padding = dense ? 5 : 7;
    const fixed = columns.map((column, i) => column.money
      ? rows.reduce((max, row) => Math.max(max, font(size).widthOfString(row[i] == null ? 'Não definido' : currency(row[i])) + 2 * padding + 2),
        Math.max(78, footer ? font(size, true).widthOfString(currency(footer[i])) + 2 * padding + 2 : 0))
      : 0);
    const remaining = width - fixed.reduce((sum, value) => sum + value, 0);
    const units = columns.reduce((sum, column) => sum + (column.money ? 0 : column.width), 0);
    const widths = columns.map((column, i) => fixed[i] || remaining * column.width / units);
    const headings = columns.map(column => column.label);
    const height = (cells, bold) => Math.max(26, ...cells.map((cell, i) =>
      font(size, bold).heightOfString(cell, { width: widths[i] - 2 * padding }) + 12));
    function row(cells, bold = false, shaded = false) {
      const h = height(cells, bold);
      let x = left;
      cells.forEach((cell, i) => {
        pdf.rect(x, y, widths[i], h).fillAndStroke(bold ? light : shaded ? '#f6f9f7' : '#ffffff', '#cadbd0');
        font(size, bold).text(cell, x + padding, y + 6, { width: widths[i] - 2 * padding, align: columns[i].money && cell !== headings[i] ? 'right' : 'left' });
        x += widths[i];
      });
      y += h;
    }
    function header() {
      if (label) line(label, 12, true);
      row(headings, true);
    }
    if (y + height(headings, true) + 60 > bottom) page();
    header();
    if (!rows.length) line(empty, 10);
    const format = values => values.map((value, j) => value == null ? 'Não definido' : columns[j].money ? currency(value) : String(value));
    const footerCells = footer && format(footer);
    rows.forEach((values, i) => {
      const cells = format(values);
      if (y + height(cells, false) > bottom) { page(); header(); }
      row(cells, false, i % 2 === 1);
    });
    if (footerCells) {
      if (y + height(footerCells, true) > bottom) { page(); header(); }
      row(footerCells, true);
    }
    y += 14;
  }

  function map() {
    if (!report.map) { line('Layout do ônibus ainda não definido.', 11); return; }
    for (let floor = 0; floor < report.map.floors; floor++) {
      if (floor) page();
      const title = report.map.floors === 1 ? 'Disposição das poltronas' : floor === 0 ? 'Piso inferior' : 'Piso superior';
      line(title, 13, true);
      const items = report.map.items.filter(item => item.floor === floor);
      const columns = Math.max(5, ...items.map(item => item.x + 1));
      const corridorIndent = items.some(item => item.x === 2 && item.type === 'seat') ? 0 : 0.55;
      const columnWidth = width / (columns - corridorIndent);
      const separateNames = columns > 7;
      const legend = [];
      const rowNumbers = [...new Set(items.map(item => item.y))].sort((a, b) => a - b);
      for (const rowNumber of rowNumbers) {
        const cells = items.filter(item => item.y === rowNumber).map(item => {
          const isSeat = item.type === 'seat';
          const name = isSeat ? report.namesBySeat.get(item.number) : '';
          if (name && separateNames) legend.push([item.number, name]);
          const label = isSeat ? String(item.number) + (name && !separateNames ? '\n' + name : '') : structures[item.type];
          const w = item.x === 2 ? columnWidth * (1 - corridorIndent) : columnWidth;
          const x = left + (item.x - (item.x > 2 ? corridorIndent : 0)) * columnWidth;
          return { label, x, w, isSeat, occupied: Boolean(name) };
        });
        const h = Math.max(29, ...cells.map(cell => font(9, cell.isSeat).heightOfString(cell.label, { width: cell.w - 8 }) + 12));
        if (y + h > bottom) { page(); line(title + ' (continuação)', 13, true); }
        for (const { label, x, w, isSeat, occupied } of cells) {
          pdf.roundedRect(x + 1, y, w - 2, h, 4).fillAndStroke(occupied ? '#d2e8d7' : isSeat ? '#ffffff' : light, '#9fbca9');
          font(9, isSeat).text(label, x + 4, y + 6, { width: w - 8, align: 'center' });
        }
        y += h + 3;
      }
      if (legend.length) {
        y += 12;
        table({ label: title + ' · Passageiros por poltrona', columns: [{ label: 'Poltrona', width: 12 }, { label: 'Nome completo', width: 48 }], rows: legend });
      }
    }
  }

  page();
  if (Object.hasOwn(report, 'map')) map();
  else report.sections.forEach(table);
  const { start, count } = pdf.bufferedPageRange();
  for (let i = 0; i < count; i++) {
    pdf.switchToPage(start + i);
    const footer = 'Página ' + (i + 1) + ' de ' + count;
    font(9).text(footer, left + width - pdf.widthOfString(footer), pdf.page.height - 34, { lineBreak: false });
  }
  pdf.end();
  return result;
}

export async function excelReport(report) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Dona Rota';
  workbook.title = report.title;
  report.sections.forEach(({ label, columns, rows, footer }, i) => {
    const sheet = workbook.addWorksheet(label === 'Totais por forma de pagamento' ? 'Formas de pagamento' : label || 'Relatório');
    sheet.columns = columns.map(column => ({ width: column.width + 4 }));
    const headings = ['Dona Rota', report.title, 'Destino: ' + report.destination, 'Data da viagem: ' + report.date];
    for (const value of headings) {
      const row = sheet.addRow([value]);
      sheet.mergeCells(row.number, 1, row.number, columns.length);
      row.height = 18 * Math.ceil(value.length / (columns.reduce((sum, c) => sum + c.width, 0) * 0.85));
      row.getCell(1).alignment = { wrapText: true };
      row.getCell(1).font = { bold: true, color: { argb: 'FF285B3F' } };
    }
    if (i === 0) {
      for (const total of report.totals) {
        const row = sheet.addRow([total.label]);
        if (columns.length > 2) sheet.mergeCells(row.number, 1, row.number, columns.length - 1);
        row.height = 30;
        row.getCell(1).alignment = { wrapText: true, vertical: 'middle' };
        row.getCell(1).font = { bold: true };
        const value = row.getCell(columns.length);
        value.value = total.money ? total.value / 100 : total.value;
        value.alignment = { vertical: 'middle' };
        value.font = { bold: true };
        if (total.money) value.numFmt = '"R$" #,##0.00';
      }
    }
    sheet.addRow([]);
    const header = sheet.addRow(columns.map(column => column.label));
    header.height = 26;
    header.eachCell(cell => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + green.slice(1).toUpperCase() } };
      cell.alignment = { wrapText: true, vertical: 'middle' };
    });
    sheet.views = [{ state: 'frozen', ySplit: header.number }];
    sheet.pageSetup = { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0,
      printTitlesRow: '1:' + header.number };
    sheet.headerFooter.oddFooter = '&RDona Rota · Página &P de &N';
    function addRow(values, isTotal = false) {
      const row = sheet.addRow(values.map((value, j) => value == null ? 'Não definido' : columns[j].money ? value / 100 : value));
      row.height = Math.max(20, ...values.map((value, j) => 16 * Math.ceil(String(value ?? '').length / (columns[j].width * 0.75))));
      row.eachCell((cell, j) => {
        cell.alignment = { vertical: 'middle', wrapText: true };
        if (columns[j - 1].money && typeof cell.value === 'number') cell.numFmt = '"R$" #,##0.00';
        if (isTotal) {
          cell.font = { bold: true };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE6F0E9' } };
        }
      });
    }
    rows.forEach(values => addRow(values));
    if (rows.length) sheet.autoFilter = { from: { row: header.number, column: 1 }, to: { row: sheet.rowCount, column: columns.length } };
    else sheet.addRow([empty]);
    if (footer) addRow(footer, true);
  });
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
