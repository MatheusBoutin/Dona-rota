async function request(id, options) {
  const url = `/api/trips/${encodeURIComponent(id)}/bus-layout`;
  let response;
  try { response = await fetch(url, options); }
  catch (cause) { console.error('Falha de conexão ao carregar layout:', cause); throw new Error('Não foi possível conectar ao servidor para carregar o ônibus.'); }
  const body = await response.json().catch(() => null);
  if (!response.ok) { console.error('Falha na API de layout:', response.status, body); throw new Error(body?.error?.message || `Não foi possível carregar o ônibus (HTTP ${response.status}).`); }
  return body;
}
export const layoutApi = {
  get: id => request(id),
  save: (id, layout) => request(id, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(layout) }),
  async templates() { const response = await fetch('/api/bus-templates'); if (!response.ok) throw new Error('Não foi possível carregar os modelos.'); return response.json(); },
  async saveTemplate(id, name) { const response = await fetch(`/api/trips/${encodeURIComponent(id)}/bus-template`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) }); const body = await response.json(); if (!response.ok) throw new Error(body?.error?.message || 'Não foi possível salvar o modelo.'); return body; },
  async applyTemplate(id, templateId) { const response = await fetch(`/api/trips/${encodeURIComponent(id)}/bus-template/${encodeURIComponent(templateId)}/apply`, { method: 'POST' }); const body = await response.json(); if (!response.ok) throw new Error(body?.error?.message || 'Não foi possível aplicar o modelo.'); return body; },
};
