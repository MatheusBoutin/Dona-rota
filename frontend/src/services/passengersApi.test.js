import { afterEach, expect, test, vi } from 'vitest';
import { passengersApi } from './passengersApi.js';
afterEach(() => vi.unstubAllGlobals());
test('cadastro em assento livre envia dados e devolve passageiro', async () => {
  const fetchMock = vi.fn().mockResolvedValue({ status: 201, ok: true, json: async () => ({ id: 4, seatNumber: 1 }) });
  vi.stubGlobal('fetch', fetchMock);
  expect(await passengersApi.create(2, 1, { name: 'Ana' })).toMatchObject({ id: 4, seatNumber: 1 });
  expect(fetchMock.mock.calls[0][0]).toBe('/api/trips/2/seats/1/passengers');
});
test('assento ocupado apresenta erro e edição usa PATCH', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ status: 409, ok: false, json: async () => ({ error: { message: 'Este assento já está ocupado.' } }) }).mockResolvedValueOnce({ status: 200, ok: true, json: async () => ({ id: 4, name: 'Bia' }) }));
  await expect(passengersApi.create(2, 1, {})).rejects.toThrow('ocupado');
  expect(await passengersApi.update(2, 4, { name: 'Bia' })).toMatchObject({ name: 'Bia' });
});
test('movimento envia destino livre ou ocupado e falha de rede é clara', async () => {
  const fetchMock = vi.fn().mockResolvedValue({ status: 200, ok: true, json: async () => ({ id: 4 }) });
  vi.stubGlobal('fetch', fetchMock);
  await passengersApi.move(2, 4, 32);
  await passengersApi.move(2, 4, 1);
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ seatNumber: 32, expectedOccupantId: null });
  expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ seatNumber: 1, expectedOccupantId: null });
  fetchMock.mockRejectedValueOnce(new Error('offline'));
  await expect(passengersApi.list(2)).rejects.toThrow('conectar');
});
test('anexos usam rotas próprias para salvar, visualizar e excluir', async () => {
  const fetchMock = vi.fn().mockResolvedValue({ status: 201, ok: true, json: async () => ({ id: 8 }) });
  vi.stubGlobal('fetch', fetchMock);
  await passengersApi.addAttachment(2, 4, { filename: 'doc.jpg', mimeType: 'image/jpeg', data: 'abc' });
  expect(passengersApi.attachmentUrl(2, 4, 8)).toContain('/attachments/8');
  fetchMock.mockResolvedValueOnce({ status: 204, ok: true });
  await passengersApi.removeAttachment(2, 4, 8);
  expect(fetchMock.mock.calls[1][1].method).toBe('DELETE');
});
