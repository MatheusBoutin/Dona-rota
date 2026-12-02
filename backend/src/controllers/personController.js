import { personService as service } from '../services/personService.js';
import { AppError } from '../services/tripService.js';

const handle = action => async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  res.locals.sensitive = true;
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) {
    return next(new AppError(403, 'PERSON_ACCESS_DENIED', 'Cadastros pessoais estão disponíveis somente no acesso local.'));
  }
  try { res.json(await action(req)); }
  catch (error) { next(error); }
};

export const personController = {
  list: handle(req => service.list(req.query.q)),
  suggestions: handle(req => service.suggestions(req.body)),
  get: handle(req => service.get(req.params.personId)),
  update: handle(req => service.update(req.params.personId, req.body)),
};
