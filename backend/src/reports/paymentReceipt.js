import { cents } from '../services/financeService.js';
import { currency, dateLabel } from './reportData.js';
import { pdfReport } from './reportFiles.js';

const categories = { bus: 'Ônibus', hotel: 'Hotel' };
const issueDate = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' });
const amountLabel = value => value == null ? 'Não definido' : currency(cents(value));
function status({ balance, totalPaid, status: condition }) {
  if (condition) return condition;
  if (balance === '0.00') return 'Quitado';
  if (balance == null) return 'Valor a definir';
  return totalPaid === '0.00' ? 'Pagamento pendente' : 'Pagamento parcial';
}

export function paymentReceipt(receipt) {
  const { snapshot, invalidatedAt, id, issuedAt, scope } = receipt;
  const { name, seat, travelDate, destination, sections, receivedBy } = snapshot;
  const total = sections.flatMap(section => section.payments).reduce((sum, payment) => sum + cents(payment.amount), 0);
  const settled = sections.every(section => section.balance === '0.00' && section.status !== 'A regularizar') &&
    sections.some(section => !section.status && Number(section.agreedAmount) > 0);
  const title = invalidatedAt ? 'Recibo invalidado' : scope !== 'payment' && settled ? 'Recibo de quitação' : 'Recibo de pagamento';
  const summary = [
    { label: 'Valor recebido neste recibo', value: total, money: true },
    { label: 'Passageiro', value: name },
    { label: 'Poltrona', value: seat ?? 'Não informada' },
    { label: 'Emissão', value: issueDate.format(new Date(issuedAt)) },
    { label: 'Recibo nº', value: id },
  ];
  if (receivedBy) summary.push({ label: 'Responsável pelo recebimento', value: receivedBy });
  if (invalidatedAt) summary.push({ label: 'Invalidado em', value: issueDate.format(new Date(invalidatedAt)) });

  return pdfReport({
    title, destination: destination || 'Destino não informado', date: dateLabel(travelDate), totals: summary,
    sections: [
      ...sections.flatMap(section => [{
        label: (categories[section.category] || 'Pagamento sem categoria') + ' | ' + status(section),
        columns: [{ label: 'Data do pagamento', width: 1 }, { label: 'Forma de pagamento', width: 1 }, { label: 'Valor recebido', money: true }],
        rows: section.payments.map(payment => [dateLabel(payment.paidOn), payment.method, cents(payment.amount)]),
      }, {
        columns: [{ label: 'Total devido', width: 1 }, { label: 'Total recebido', width: 1 }, { label: 'Saldo pendente', width: 1 }],
        rows: [[amountLabel(section.agreedAmount), amountLabel(section.totalPaid), amountLabel(section.balance)]],
      }]),
      { columns: [{ label: 'Assinatura da responsável pelo recebimento', width: 1 }], rows: [['________________________________________']] },
    ],
  });
}
