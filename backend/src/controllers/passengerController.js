import { passengerService as service } from '../services/passengerService.js';
const handle = fn => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
export const passengerController = {
  list: handle(async (req, res) => res.json(await service.list(req.params.tripId))),
  states: handle(async (req, res) => res.json(await service.states(req.params.tripId))),
  setState: handle(async (req, res) => res.json(await service.setState(req.params.tripId, req.params.seatNumber, req.body?.status))),
  undo: handle(async (req, res) => res.json(await service.undo(req.params.tripId, req.body?.moveId))),
  create: handle(async (req, res) => res.status(201).json(await service.create(req.params.tripId, req.params.seatNumber, req.body))),
  update: handle(async (req, res) => res.json(await service.update(req.params.tripId, req.params.passengerId, req.body))),
  remove: handle(async (req, res) => { await service.remove(req.params.tripId, req.params.passengerId); res.status(204).end(); }),
  move: handle(async (req, res) => res.json(await service.move(req.params.tripId, req.params.passengerId, req.body?.seatNumber, req.body?.expectedOccupantId))),
  addAttachment: handle(async (req, res) => res.status(201).json(await service.addAttachment(req.params.tripId, req.params.passengerId, req.body))),
  getAttachment: handle(async (req, res) => { const file = await service.attachment(req.params.tripId, req.params.passengerId, req.params.attachmentId); res.type(file.mimeType).set('Cache-Control', 'no-store').send(file.content); }),
  removeAttachment: handle(async (req, res) => { await service.removeAttachment(req.params.tripId, req.params.passengerId, req.params.attachmentId); res.status(204).end(); }),
};
