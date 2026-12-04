import { receiptService } from '../services/receiptService.js';
import { paymentReceipt } from '../reports/paymentReceipt.js';

const sensitive = handler => async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  res.locals.sensitive = true;
  try { await handler(req, res); } catch (error) { next(error); }
};

export const receiptController = {
  issue: sensitive(async (req, res) => {
    const { tripId, passengerId } = req.params;
    const { id, invalidatedAt } = await receiptService.issue(tripId, passengerId, req.body ?? {});
    res.json({ id, invalidatedAt });
  }),
  pdf: sensitive(async (req, res) => {
    const { tripId, passengerId, receiptId } = req.params;
    const receipt = await receiptService.get(tripId, passengerId, receiptId);
    const disposition = req.query.download === '1' ? 'attachment' : 'inline';
    const file = await paymentReceipt(receipt);
    res.set('Content-Disposition', `${disposition}; filename="dona-rota-recibo-${receipt.id}.pdf"`);
    res.type('application/pdf').send(file);
  }),
};
