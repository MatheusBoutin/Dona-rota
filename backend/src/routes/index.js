import { Router } from 'express';
import { tripController } from '../controllers/tripController.js';
import { passengerController as passenger } from '../controllers/passengerController.js';
import { layoutService } from '../services/layoutService.js';

const router = Router();

router.get('/api/health', (_request, response) => {
  response.json({ status: 'ok', message: 'Backend funcionando' });
});
router.route('/api/trips').get(tripController.list).post(tripController.create);
router.route('/api/trips/:id').get(tripController.get).patch(tripController.update).delete(tripController.remove);
router.get('/api/trips/:id/bus-layout', async (req, res, next) => { try { res.json(await layoutService.get(req.params.id)); } catch (error) { next(error); } });
router.put('/api/trips/:id/bus-layout', async (req, res, next) => { try { res.json(await layoutService.save(req.params.id, req.body)); } catch (error) { next(error); } });
router.get('/api/bus-templates', async (_req, res, next) => { try { res.json(await layoutService.templates()); } catch (error) { next(error); } });
router.post('/api/trips/:id/bus-template', async (req, res, next) => { try { res.status(201).json(await layoutService.saveTemplate(req.params.id, req.body?.name)); } catch (error) { next(error); } });
router.post('/api/trips/:id/bus-template/:templateId/apply', async (req, res, next) => { try { res.json(await layoutService.applyTemplate(req.params.id, req.params.templateId)); } catch (error) { next(error); } });
router.get('/api/trips/:tripId/passengers', passenger.list);
router.post('/api/trips/:tripId/passengers/undo', passenger.undo);
router.get('/api/trips/:tripId/seat-states', passenger.states);
router.put('/api/trips/:tripId/seats/:seatNumber/state', passenger.setState);
router.post('/api/trips/:tripId/seats/:seatNumber/passengers', passenger.create);
router.route('/api/trips/:tripId/passengers/:passengerId').patch(passenger.update).delete(passenger.remove);
router.post('/api/trips/:tripId/passengers/:passengerId/move', passenger.move);
router.post('/api/trips/:tripId/passengers/:passengerId/attachments', passenger.addAttachment);
router.route('/api/trips/:tripId/passengers/:passengerId/attachments/:attachmentId').get(passenger.getAttachment).delete(passenger.removeAttachment);

export default router;
