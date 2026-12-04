export function errorHandler(error, _req, res, _next) {
  if (error.parent?.constraint === 'trip_closed') {
    return res.status(409).json({ error: { code: 'TRIP_CLOSED', message: error.parent.message } });
  }
  if (error.name === 'SequelizeUniqueConstraintError') {
    const duplicatePayment = error.parent?.constraint === 'payments_passenger_request_unique';
    return res.status(409).json({ error: duplicatePayment
      ? { code: 'DUPLICATE_REQUEST', message: 'Este pagamento já foi registrado. Atualize os dados e tente novamente.' }
      : { code: 'SEAT_OCCUPIED', message: 'Este assento já está ocupado. Atualize o mapa e tente novamente.' } });
  }
  if (error.type === 'entity.too.large') return res.status(413).json({ error: { code: 'IMAGE_TOO_LARGE', message: 'A foto deve ter até 5 MB.' } });
  if (error.type === 'entity.parse.failed') return res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Dados inválidos.' } });
  const status = error.status && error.status < 500 ? error.status : 500;
  if (status === 500) console.error('Falha interna na API:', res.locals.sensitive ? error.name : error);
  return res.status(status).json({ error: {
    code: status === 500 ? 'INTERNAL_ERROR' : error.code,
    message: status === 500 ? 'Não foi possível concluir a operação. Tente novamente.' : error.message,
    ...(error.details ? { details: error.details } : {}),
  } });
}
