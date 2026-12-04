async function request(path, options = {}) {
  let response;
  try { response = await fetch(`/api/trips${path}`, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers } }); }
  catch { throw new Error('Não foi possível conectar. Verifique sua conexão e tente novamente.'); }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok) throw Object.assign(new Error(data?.error?.message || 'Não foi possível concluir a operação.'), {
    code: data?.error?.code, details: data?.error?.details,
  });
  if (data === null) throw new Error('Recebemos uma resposta inesperada. Tente novamente.');
  return data;
}
export const tripsApi = {
  list: () => request(''),
  get: (id) => request(`/${id}`),
  summary: (id) => request(`/${id}/summary`),
  history(id, { category, before } = {}) {
    const params = new URLSearchParams();
    if (category) params.set('category', category);
    if (before) params.set('before', before);
    return request(`/${id}/history?${params}`);
  },
  setClosure: (id, closed) => request(`/${id}/closure`, {
    method: 'PUT', body: JSON.stringify({ closed, confirmed: true }),
  }),
  create: (data) => request('', { method: 'POST', body: JSON.stringify(data) }),
  update: (id, data) => request(`/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  remove: (id) => request(`/${id}`, { method: 'DELETE' }),
};
