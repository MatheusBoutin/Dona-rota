import { expenseService as service } from '../services/expenseService.js';

const handle = (action, status = 200) => async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  try { res.status(status).json(await action(req.params, req.body)); }
  catch (error) { next(error); }
};

export const expenseController = {
  get: handle(({ tripId }) => service.get(tripId)),
  create: handle(({ tripId }, body) => service.save(tripId, null, body), 201),
  update: handle(({ tripId, expenseId }, body) => service.save(tripId, expenseId, body)),
  remove: handle(({ tripId, expenseId }) => service.remove(tripId, expenseId)),
  pay: handle(({ tripId, expenseId }, body) => service.pay(tripId, expenseId, body), 201),
};
