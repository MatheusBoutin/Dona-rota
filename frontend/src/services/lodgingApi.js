async function request(tripId, path = '', method = 'GET', data) {
  const response = await fetch('/api/trips/' + encodeURIComponent(tripId) + '/lodging' + path, {
    method, cache: 'no-store',
    ...(data !== undefined ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {}),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error?.message || 'Não foi possível concluir a operação de hospedagem.');
  if (method !== 'GET' && globalThis.BroadcastChannel) {
    const channel = new BroadcastChannel('dona-rota-lodging');
    channel.postMessage(String(tripId));
    channel.close();
  }
  return body;
}

export function onLodgingChange(listener) {
  if (!globalThis.BroadcastChannel) return;
  const channel = new BroadcastChannel('dona-rota-lodging');
  channel.onmessage = event => listener(event.data);
  return () => channel.close();
}

export const lodgingApi = {
  get: id => request(id),
  saveRoom: (id, roomId, room) => roomId == null ? request(id, '/rooms', 'POST', room) : request(id, '/rooms/' + roomId, 'PUT', room),
  deleteRoom: (id, roomId) => request(id, '/rooms/' + roomId, 'DELETE'),
  preferences: (id, passengerId, data) => request(id, '/passengers/' + passengerId, 'PATCH', data),
  move: (id, passengerId, data) => request(id, '/passengers/' + passengerId + '/room', 'PUT', data),
};
