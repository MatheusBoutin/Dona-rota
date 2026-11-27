import { tripService } from '../services/tripService.js';

const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
export const tripController = {
  create: handle(async (req, res) => res.status(201).json(await tripService.create(req.body))),
  list: handle(async (_req, res) => res.json(await tripService.list())),
  get: handle(async (req, res) => res.json(await tripService.get(req.params.id))),
  update: handle(async (req, res) => res.json(await tripService.update(req.params.id, req.body))),
  remove: handle(async (req, res) => { await tripService.remove(req.params.id); res.status(204).end(); }),
};
