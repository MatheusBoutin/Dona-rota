import { financeService } from '../services/financeService.js';

const handle = fn => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
export const financeController = {
  get: handle(async (req, res) => res.json(await financeService.get(req.params.tripId, req.params.passengerId, req.query.category))),
  setTerms: handle(async (req, res) => res.json(await financeService.setTerms(req.params.tripId, req.params.passengerId, req.body, req.query.category))),
  register: handle(async (req, res) => res.status(201).json(await financeService.register(req.params.tripId, req.params.passengerId, req.body, req.query.category))),
  cancel: handle(async (req, res) => res.json(await financeService.cancel(req.params.tripId, req.params.passengerId, req.params.paymentId, req.query.category))),
};
