import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';
import TripDetailsView from './TripDetailsView.vue';
import TripsView from './TripsView.vue';
import { tripsApi } from '../services/tripsApi.js';

vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { id: '1' }, query: {} }),
  useRouter: () => ({}),
}));
vi.mock('../services/tripsApi.js', () => ({
  tripsApi: { list: vi.fn(), summary: vi.fn(), setClosure: vi.fn() },
}));

const options = { global: { stubs: { RouterLink: RouterLinkStub } } };
const trip = { id: 1, destination: 'Serra', createdAt: '2026-12-01', fundraisingGoal: '100.00', seatCapacity: 40 };
const closedAt = '2026-12-04T12:00:00Z';

it('filtra as viagens por situação', async () => {
  tripsApi.list.mockResolvedValue([trip, { ...trip, id: 2, destination: 'Praia', closedAt }]);
  const view = mount(TripsView, options);
  await flushPromises();
  expect(view.findAll('article h2').map(title => title.text())).toEqual(['Serra']);
  await view.get('select').setValue('closed');
  expect(view.findAll('article h2').map(title => title.text())).toEqual(['Praia']);
  await view.get('select').setValue('all');
  expect(view.findAll('article')).toHaveLength(2);
  view.unmount();
});

it('mostra os indicadores e permite encerrar com pendências e reabrir após confirmação', async () => {
  let current = trip;
  tripsApi.summary.mockImplementation(async () => ({
    trip: current, occupiedSeats: 4, totalCollected: '25.00', balance: '75.00',
    awaitingRoom: 3, pendingPayments: 2, pendingExpenses: '5.00',
  }));
  tripsApi.setClosure.mockImplementation(async (_id, closed) => {
    current = { ...trip, closedAt: closed ? closedAt : null };
    return current;
  });
  const view = mount(TripDetailsView, options);
  await flushPromises();
  const dialog = view.get('dialog').element;
  dialog.showModal = vi.fn();
  dialog.close = vi.fn();
  expect(view.get('progress').attributes('value')).toBe('25');
  expect(view.get('.indicators').text()).toContain('4 de 40');
  await view.get('.delete-area .subtle').trigger('click');
  await flushPromises();
  expect(dialog.showModal).toHaveBeenCalledOnce();
  expect(view.findAll('dialog li')).toHaveLength(3);
  expect(tripsApi.setClosure).not.toHaveBeenCalled();
  await view.get('dialog .primary').trigger('click');
  await flushPromises();
  expect(tripsApi.setClosure).toHaveBeenLastCalledWith('1', true);
  expect(view.text()).toContain('Encerrada · somente consulta');
  expect(view.get('nav').text()).toContain('Relatórios');
  expect(view.get('nav').text()).not.toContain('Editar viagem');
  await view.get('.delete-area .subtle').trigger('click');
  await flushPromises();
  await view.get('dialog .primary').trigger('click');
  await flushPromises();
  expect(tripsApi.setClosure).toHaveBeenLastCalledWith('1', false);
  expect(view.get('nav').text()).toContain('Editar viagem');
  view.unmount();
});
