import { randomUUID } from 'node:crypto';
import { QueryTypes } from 'sequelize';
import sequelize from '../config/database.js';
import Payment from '../models/Payment.js';
import Trip from '../models/Trip.js';
import { loadCategoryFinance, lockedPassenger, validId } from './financeService.js';
import { findPerson } from './personService.js';
import { AppError } from './tripService.js';

const select = 'SELECT r.* FROM "PaymentReceipts" r';
const newest = 'ORDER BY r."issuedAt" DESC, r.id DESC LIMIT 1';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const scopes = ['bus', 'hotel', 'complete'];
const fail = (status, code, message) => { throw new AppError(status, code, message); };

async function selectReceipt(sql, replacements, transaction) {
  const [receipt] = await sequelize.query(sql, { replacements, transaction, type: QueryTypes.SELECT });
  return receipt;
}

async function section(passenger, category, transaction) {
  const { agreedAmount, totalPaid, balance, status, payments } = await loadCategoryFinance(passenger, transaction, category, true);
  return {
    category, agreedAmount, totalPaid, balance,
    ...(['Cortesia', 'Não utilizará hotel'].includes(status) ? { status } : {}),
    payments: payments.filter(payment => !payment.canceledAt).map(({ id, amount, method, paidOn }) => ({ id, amount, method, paidOn })),
  };
}

export const receiptService = {
  async issue(tripId, passengerId, { paymentId, scope, receivedBy }) {
    if (paymentId != null) scope = 'payment';
    else if (!scopes.includes(scope)) fail(400, 'INVALID_RECEIPT_SCOPE', 'Escolha Ônibus, Hotel ou Completo.');
    if (receivedBy != null && (typeof receivedBy !== 'string' || receivedBy.length > 120)) {
      fail(400, 'INVALID_RECEIVER', 'Informe até 120 caracteres para a responsável pelo recebimento.');
    }

    return sequelize.transaction(async transaction => {
      const passenger = await lockedPassenger(tripId, passengerId, transaction, { allowClosed: true });
      const params = { passengerId: passenger.id, scope };
      const scoped = `${select} WHERE r."passengerId" = :passengerId AND r.scope = :scope`;
      const trip = await Trip.findByPk(passenger.tripId, { transaction });
      if (trip.closedAt) {
        const matching = scope === 'payment' ? ' AND r."paymentIds" @> ARRAY[:paymentId]::integer[]' : '';
        if (scope === 'payment') params.paymentId = validId(paymentId);
        const existing = await selectReceipt(`${scoped}${matching} ORDER BY (r."invalidatedAt" IS NULL) DESC, r."issuedAt" DESC, r.id DESC LIMIT 1`, params, transaction);
        if (existing) return existing;
        fail(409, 'TRIP_CLOSED', 'Nenhum recibo foi emitido para esta seleção. Reabra a viagem para emitir um recibo.');
      }
      let sections, paymentIds;

      if (scope === 'payment') {
        const payment = await Payment.findOne({
          where: { id: validId(paymentId), passengerId: passenger.id },
          transaction, lock: transaction.LOCK.UPDATE,
        });
        params.paymentId = validId(paymentId);
        const matching = `${scoped} AND r."paymentIds" @> ARRAY[:paymentId]::integer[]`;
        if (!payment || payment.canceledAt) {
          const archived = await selectReceipt(`${matching} ${newest}`, params, transaction);
          if (archived) return archived;
          fail(409, 'PAYMENT_UNAVAILABLE', 'O pagamento foi cancelado ou não está disponível para emissão.');
        }
        const existing = await selectReceipt(`${matching} AND r."invalidatedAt" IS NULL ${newest}`, params, transaction);
        if (existing) return existing;
        const finance = await section(passenger, payment.category, transaction);
        finance.payments = finance.payments.filter(entry => entry.id === payment.id);
        sections = [finance];
        paymentIds = [payment.id];
      } else {
        const categories = scope === 'complete' ? ['bus', 'hotel'] : [scope];
        sections = [];
        for (const category of categories) sections.push(await section(passenger, category, transaction));
        if (scope === 'complete') {
          const legacy = await section(passenger, null, transaction);
          if (legacy.payments.length) {
            const configured = passenger.legacyTermsReviewed ||
              sections.some(finance => finance.agreedAmount != null && finance.status !== 'Não utilizará hotel');
            sections.push({ ...legacy, ...(configured ? { agreedAmount: null, balance: null } : {}), status: 'A regularizar' });
          }
        }
        paymentIds = sections.flatMap(finance => finance.payments.map(payment => payment.id));
        if (!paymentIds.length) fail(409, 'NO_RECEIPT_PAYMENTS', 'Ainda não há pagamentos ativos nas categorias selecionadas.');
        const existing = await selectReceipt(
          `${scoped} AND r."invalidatedAt" IS NULL AND r.snapshot->'sections' = CAST(:sections AS jsonb) ${newest}`,
          { ...params, sections: JSON.stringify(sections) }, transaction,
        );
        if (existing) return existing;
      }

      const person = await findPerson(passenger.personId, transaction);
      const snapshot = {
        name: person.name, seat: passenger.seatNumber, destination: trip.destination, travelDate: trip.travelDate,
        receivedBy: receivedBy?.trim() || null, sections,
      };
      return selectReceipt(`
        INSERT INTO "PaymentReceipts" (id, "passengerId", scope, "paymentIds", snapshot)
        VALUES (:id, :passengerId, :scope, ARRAY[:paymentIds]::integer[], CAST(:snapshot AS jsonb))
        RETURNING *
      `, { ...params, id: randomUUID(), paymentIds, snapshot: JSON.stringify(snapshot) }, transaction);
    });
  },
  async get(tripId, passengerId, id) {
    if (!uuid.test(id)) fail(400, 'INVALID_RECEIPT_ID', 'Identificador de recibo inválido.');
    const receipt = await selectReceipt(`
      ${select} JOIN "Passengers" p ON p.id = r."passengerId"
      WHERE p."tripId" = :tripId AND p.id = :passengerId AND r.id = :id
    `, { tripId: validId(tripId), passengerId: validId(passengerId), id });
    if (!receipt) fail(404, 'RECEIPT_NOT_FOUND', 'Recibo não encontrado.');
    return receipt;
  },
};
