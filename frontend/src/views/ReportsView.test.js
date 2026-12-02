import { afterEach, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import ReportsView from './ReportsView.vue';
import { lodgingApi } from '../services/lodgingApi.js';
import { fetchReport } from '../services/reportsApi.js';

vi.mock('vue-router', () => ({ useRoute: () => ({ params: { id: '7' } }) }));
vi.mock('../services/reportsApi.js', () => ({ fetchReport: vi.fn() }));

let view;
afterEach(() => {
  view?.unmount();
  vi.unstubAllGlobals();
});

it('usa o mesmo campo visual para ordenação e categoria financeira', async () => {
  view = mount(ReportsView, { global: { stubs: ['RouterLink'] } });
  const options = view.findAll('#report-order.select-field option');
  expect(options.map(option => option.text())).toEqual(['Número da poltrona', 'Ordem alfabética']);
  await view.findAll('.report').find(item => item.text() === 'Relatório financeiro').trigger('click');
  expect(view.find('#finance-scope.select-field').exists()).toBe(true);
});

it('substitui a prévia automaticamente após alteração nos quartos da viagem', async () => {
  const listeners = new Set();
  vi.stubGlobal('BroadcastChannel', class {
    constructor() { listeners.add(this); }
    postMessage(data) { for (const listener of listeners) if (listener !== this) listener.onmessage?.({ data }); }
    close() { listeners.delete(this); }
  });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }));
  const revokeObjectURL = vi.fn();
  vi.stubGlobal('URL', { createObjectURL: vi.fn().mockReturnValueOnce('blob:anterior').mockReturnValueOnce('blob:atual'), revokeObjectURL });
  fetchReport.mockResolvedValue(new Blob());
  view = mount(ReportsView, { global: { stubs: ['RouterLink'] } });
  await view.findAll('.report').find(item => item.text() === 'Relação de quartos').trigger('click');
  await view.get('form').trigger('submit');
  await flushPromises();
  expect(view.get('iframe').attributes('src')).toBe('blob:anterior');

  await lodgingApi.deleteRoom('8', 2);
  expect(fetchReport).toHaveBeenCalledTimes(1);
  await lodgingApi.deleteRoom('7', 2);
  await flushPromises();
  expect(revokeObjectURL).toHaveBeenCalledWith('blob:anterior');
  expect(fetchReport).toHaveBeenCalledTimes(2);
  expect(view.get('iframe').attributes('src')).toBe('blob:atual');
});
