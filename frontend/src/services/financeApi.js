async function request(path, options = {}) {
  let response;
  try { response = await fetch(path, { cache: 'no-store', ...options, headers: { 'Content-Type': 'application/json', ...options.headers } }); }
  catch { throw new Error('Não foi possível conectar. Verifique a conexão e tente novamente.'); }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (data?.error?.message && data.error.code !== 'INTERNAL_ERROR') throw new Error(data.error.message);
    if (response.status === 404 && !data?.error) throw new Error('A rota de pagamentos está indisponível nesta versão do servidor.');
    throw new Error('O servidor encontrou um erro ao processar os dados de pagamentos.');
  }
  if (data == null) throw new Error('O servidor retornou uma resposta inválida para os dados de pagamentos.');
  return data;
}
const base = (tripId, passengerId) => `/api/trips/${encodeURIComponent(tripId)}/passengers/${encodeURIComponent(passengerId)}`;
const scope = category => category ? '?category=' + encodeURIComponent(category) : '';
export const financeApi = {
  list: tripId => request(`/api/trips/${encodeURIComponent(tripId)}/finance`),
  overview: (tripId, passengerId) => request(`${base(tripId, passengerId)}/finance-overview`),
  reviewLegacyTerms: (tripId, passengerId, data) => request(`${base(tripId, passengerId)}/finance-review`, { method: 'POST', body: JSON.stringify(data) }),
  get: (tripId, passengerId, category) => request(`${base(tripId, passengerId)}/finance${scope(category)}`),
  setTerms: (tripId, passengerId, data, category) => request(`${base(tripId, passengerId)}/finance${scope(category)}`, { method: 'PUT', body: JSON.stringify(data) }),
  register: (tripId, passengerId, data, category) => request(`${base(tripId, passengerId)}/payments${scope(category)}`, { method: 'POST', body: JSON.stringify(data) }),
  cancel: (tripId, passengerId, paymentId, category) => request(`${base(tripId, passengerId)}/payments/${paymentId}/cancel${scope(category)}`, { method: 'POST' }),
  issueReceipt: (tripId, passengerId, data) => request(`${base(tripId, passengerId)}/receipts`, { method: 'POST', body: JSON.stringify(data) }),
  receiptUrl: (tripId, passengerId, id) => `${base(tripId, passengerId)}/receipts/${encodeURIComponent(id)}.pdf`,
};
