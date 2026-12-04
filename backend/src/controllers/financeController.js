import { financeService } from '../services/financeService.js';

const handle = fn => (req, res, next) => Promise.resolve(fn(req, res)).catch(error => {
  const code = error.original?.code;
  if (error.name === 'SequelizeDatabaseError' && ['42703', '42P01'].includes(code)) {
    console.error('Schema financeiro incompatível com a API:', error.original.message);
    return res.status(503).json({ error: {
      code: 'FINANCE_SCHEMA_MISMATCH',
      message: 'O banco de dados de pagamentos precisa ser atualizado. Solicite a aplicação das migrações.',
    } });
  }
  if (error.name?.startsWith('SequelizeConnection')) {
    console.error('Falha na conexão com o banco de pagamentos:', error.name);
    return res.status(503).json({ error: {
      code: 'FINANCE_DATABASE_UNAVAILABLE',
      message: 'O banco de dados de pagamentos está indisponível. Tente novamente em instantes.',
    } });
  }
  return next(error);
});
export const financeController = {
  list: handle(async (req, res) => res.json(await financeService.list(req.params.tripId))),
  overview: handle(async (req, res) => res.json(await financeService.overview(req.params.tripId, req.params.passengerId))),
  reviewLegacyTerms: handle(async (req, res) => {
    await financeService.reviewLegacyTerms(req.params.tripId, req.params.passengerId, req.body);
    res.sendStatus(204);
  }),
  get: handle(async (req, res) => res.json(await financeService.get(req.params.tripId, req.params.passengerId, req.query.category))),
  setTerms: handle(async (req, res) => res.json(await financeService.setTerms(req.params.tripId, req.params.passengerId, req.body, req.query.category))),
  register: handle(async (req, res) => res.status(201).json(await financeService.register(req.params.tripId, req.params.passengerId, req.body, req.query.category))),
  cancel: handle(async (req, res) => res.json(await financeService.cancel(req.params.tripId, req.params.passengerId, req.params.paymentId, req.query.category))),
};
