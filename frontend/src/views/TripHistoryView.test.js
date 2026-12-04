import { flushPromises, mount } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';
import { tripsApi } from '../services/tripsApi.js';
import TripHistoryView from './TripHistoryView.vue';

vi.mock('vue-router', () => ({ useRoute: () => ({ params: { id: '1' } }) }));
vi.mock('../services/tripsApi.js', () => ({ tripsApi: { history: vi.fn() } }));

it('exibe grupos de data, valores e categorias e carrega registros anteriores', async () => {
  const closed = { id: '3', entityId: '1', entity: 'trip', category: 'trip', operation: 'closed', occurredAt: '2026-12-04T16:00:00Z' };
  const payment = {
    id: '2', entityId: '5', entity: 'payment', category: 'payments', operation: 'updated',
    occurredAt: '2026-12-03T16:00:00Z', before: { amount: 25 }, after: { amount: 30 },
  };
  tripsApi.history.mockResolvedValueOnce({ events: [closed], nextCursor: '3' })
    .mockResolvedValue({ events: [payment], nextCursor: null });
  const view = mount(TripHistoryView, { global: { stubs: { RouterLink: true } } });
  await flushPromises();
  expect(view.get('h3').text()).toBe('Viagem encerrada');
  await view.get('button').trigger('click');
  await flushPromises();
  expect(tripsApi.history).toHaveBeenLastCalledWith('1', { category: '', before: '3' });
  expect(view.findAll('.history-day')).toHaveLength(2);
  expect(view.get('details').text()).toContain('25,00');
  expect(view.get('details').text()).toContain('30,00');
  await view.get('select').setValue('payments');
  await flushPromises();
  expect(tripsApi.history).toHaveBeenLastCalledWith('1', { category: 'payments', before: null });
  expect(view.findAll('.history-day')).toHaveLength(1);
  expect(view.text()).not.toContain('Viagem encerrada');
  view.unmount();
});
