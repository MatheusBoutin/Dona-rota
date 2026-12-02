async function request(path, options = {}) {
  let response;
  try { response = await fetch(path, { cache: 'no-store', ...options, headers: { 'Content-Type': 'application/json', ...options.headers } }); }
  catch { throw new Error('Não foi possível conectar. Verifique a conexão e tente novamente.'); }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error?.message || 'Não foi possível concluir a operação.');
  return data;
}
const base = (tripId, passengerId) => `/api/trips/${encodeURIComponent(tripId)}/passengers/${encodeURIComponent(passengerId)}`;
const scope = category => category ? '?category=' + encodeURIComponent(category) : '';
export const financeApi = {
  get: (tripId, passengerId, category) => request(`${base(tripId, passengerId)}/finance${scope(category)}`),
  setTerms: (tripId, passengerId, data, category) => request(`${base(tripId, passengerId)}/finance${scope(category)}`, { method: 'PUT', body: JSON.stringify(data) }),
  register: (tripId, passengerId, data, category) => request(`${base(tripId, passengerId)}/payments${scope(category)}`, { method: 'POST', body: JSON.stringify(data) }),
  cancel: (tripId, passengerId, paymentId, category) => request(`${base(tripId, passengerId)}/payments/${paymentId}/cancel${scope(category)}`, { method: 'POST' }),
};
