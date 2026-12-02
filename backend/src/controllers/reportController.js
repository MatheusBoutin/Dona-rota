import { loadReport } from '../reports/reportData.js';
import { pdfReport, excelReport } from '../reports/reportFiles.js';
import { AppError } from '../services/tripService.js';

export async function exportReport(req, res, next) {
  res.set('Cache-Control', 'no-store');
  res.locals.sensitive = true;
  try {
    const { tripId, type, format } = req.params;
    if (!['pdf', 'xlsx'].includes(format) || (type === 'map' && format !== 'pdf')) {
      throw new AppError(400, 'INVALID_REPORT_FORMAT', 'Formato indisponível para este relatório.');
    }
    const scope = req.query.scope ?? 'complete';
    const includePreferences = type === 'lodging' && req.query.preferences === '1';
    const report = await loadReport(tripId, type, req.query.sort ?? 'seat', scope, includePreferences);
    const file = await (format === 'pdf' ? pdfReport(report) : excelReport(report));
    const suffix = type === 'finance' ? '-' + scope : '';
    res.set('Content-Disposition', 'attachment; filename="dona-rota-' + tripId + '-' + type + suffix + '.' + format + '"');
    res.type(format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(file);
  } catch (error) { next(error); }
}
