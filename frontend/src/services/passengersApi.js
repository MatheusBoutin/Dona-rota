async function request(path, options = {}) {
  let response;
  try { response = await fetch(`/api/trips${path}`, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers } }); }
  catch (cause) { console.error('Falha de conexão na API de passageiros:', path, cause); throw new Error('Não foi possível conectar. Verifique sua conexão e tente novamente.'); }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok) { console.error('Falha na API de passageiros:', path, response.status, data); throw new Error(data?.error?.message || `Falha ao consultar passageiros (HTTP ${response.status}).`); }
  return data;
}
const base = id => `/${encodeURIComponent(id)}/passengers`;
export const passengersApi = {
  list: id => request(base(id)),
  states: id => request(`/${id}/seat-states`),
  setState: (id, seat, status) => request(`/${id}/seats/${seat}/state`, { method: 'PUT', body: JSON.stringify({ status }) }),
  undo: (id, moveId) => request(`${base(id)}/undo`, { method: 'POST', body: JSON.stringify({ moveId }) }),
  create: (id, seat, data) => request(`/${id}/seats/${seat}/passengers`, { method: 'POST', body: JSON.stringify(data) }),
  update: (id, passengerId, data) => request(`${base(id)}/${passengerId}`, { method: 'PATCH', body: JSON.stringify(data) }),
  documents: (id, passengerId) => request(`${base(id)}/${passengerId}/documents`, { cache: 'no-store' }),
  remove: (id, passengerId) => request(`${base(id)}/${passengerId}`, { method: 'DELETE' }),
  move: (id, passengerId, seatNumber, expectedOccupantId = null) => request(`${base(id)}/${passengerId}/move`, { method: 'POST', body: JSON.stringify({ seatNumber, expectedOccupantId }) }),
  addAttachment: (id, passengerId, file) => request(`${base(id)}/${passengerId}/attachments`, { method: 'POST', body: JSON.stringify(file) }),
  removeAttachment: (id, passengerId, attachmentId) => request(`${base(id)}/${passengerId}/attachments/${attachmentId}`, { method: 'DELETE' }),
  attachmentUrl: (id, passengerId, attachmentId) => `/api/trips${base(id)}/${passengerId}/attachments/${attachmentId}`,
};
