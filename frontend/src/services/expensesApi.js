async function request(id, path = '', method = 'GET', data) {
  const response = await fetch('/api/trips/' + encodeURIComponent(id) + '/expenses' + path, {
    method, cache: 'no-store',
    ...(data !== undefined ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {}),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error?.message || 'Não foi possível concluir a operação.');
  return body;
}

export const expensesApi = {
  get: id => request(id),
  save: (id, expenseId, data) => expenseId == null ? request(id, '', 'POST', data) : request(id, '/' + expenseId, 'PUT', data),
  remove: (id, expenseId) => request(id, '/' + expenseId, 'DELETE'),
  pay: (id, expenseId, data) => request(id, '/' + expenseId + '/payments', 'POST', data),
};
