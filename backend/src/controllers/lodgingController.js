import { lodgingService as service } from '../services/lodgingService.js';

const handle = (action, status = 200) => async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  res.locals.sensitive = true;
  try { res.status(status).json(await action(req.params, req.body)); }
  catch (error) { next(error); }
};

export const lodgingController = {
  get: handle(({ tripId }) => service.get(tripId)),
  createRoom: handle(({ tripId }, body) => service.saveRoom(tripId, null, body), 201),
  updateRoom: handle(({ tripId, roomId }, body) => service.saveRoom(tripId, roomId, body)),
  deleteRoom: handle(({ tripId, roomId }) => service.deleteRoom(tripId, roomId)),
  updatePreferences: handle(({ tripId, passengerId }, body) => service.updatePreferences(tripId, passengerId, body)),
  move: handle(({ tripId, passengerId }, body) => service.move(tripId, passengerId, body)),
};
