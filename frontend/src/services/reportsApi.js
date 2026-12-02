export async function fetchReport({ id, type, sort, format, scope, includePreferences, signal }) {
  const params = new URLSearchParams({ sort });
  if (scope) params.set('scope', scope);
  if (includePreferences) params.set('preferences', '1');
  const response = await fetch('/api/trips/' + encodeURIComponent(id) + '/reports/' + type + '/' + format + '?' + params, {
    cache: 'no-store',
    signal,
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error?.message || 'Não foi possível gerar o relatório.');
  }
  return response.blob();
}
