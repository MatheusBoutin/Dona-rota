async function request(path = '', method = 'GET', data) {
  const response = await fetch('/api/people' + path, {
    method, cache: 'no-store',
    ...(data !== undefined ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {}),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error?.message || 'Não foi possível consultar os cadastros.');
  return body;
}

export const peopleApi = {
  list: (query = '') => request('?q=' + encodeURIComponent(query)),
  get: id => request('/' + encodeURIComponent(id)),
  update: (id, data) => request('/' + encodeURIComponent(id), 'PATCH', data),
  suggestions: data => request('/suggestions', 'POST', data),
};
