import { afterEach, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import ExpensesView from './ExpensesView.vue';
import { expensesApi as api } from '../services/expensesApi.js';

vi.mock('vue-router', () => ({ useRoute: () => ({ params: { id: '7' } }) }));
vi.mock('../services/expensesApi.js', () => ({ expensesApi: { get: vi.fn(), pay: vi.fn(), remove: vi.fn() } }));
const state = {
  destination: 'Serra Negra', categories: [],
  totals: { contracted: 10000, paid: 0, pending: 10000, received: 20000, cash: 20000, projected: 10000 },
  expenses: [{ id: 3, description: 'Hotel Serra', category: 'hotel', contracted: 10000, paid: 0, pending: 10000, status: 'Pendente', history: [] }],
};
let view;
const button = label => view.findAll('button').find(item => item.text() === label);
async function show() {
  api.get.mockResolvedValue(structuredClone(state));
  view = mount(ExpensesView, { global: { stubs: ['RouterLink'] } });
  await flushPromises();
}
afterEach(() => { view?.unmount(); vi.resetAllMocks(); });

it('atualiza saldo, status e histórico após pagamento parcial', async () => {
  const updated = structuredClone(state);
  Object.assign(updated.expenses[0], {
    paid: 2525, pending: 7475, status: 'Parcial', history: [{ id: 1, amount: 2525, paidOn: '2026-12-01' }],
  });
  Object.assign(updated.totals, { paid: 2525, pending: 7475, cash: 17475 });
  api.pay.mockResolvedValue(updated);
  await show();
  await button('Registrar pagamento').trigger('click');
  await view.get('#expense-amount').setValue('25,25');
  await view.get('#expense-paid-on').setValue('2026-12-01');
  await view.get('form').trigger('submit');
  await flushPromises();
  expect(api.pay).toHaveBeenCalledWith('7', 3, { amount: '25.25', paidOn: '2026-12-01', idempotencyKey: expect.any(String) });
  expect(view.get('.expense').text()).toContain('Parcial');
  expect(view.get('.expense details').text()).toContain('25,25');
  expect(view.get('.indicators').text()).toContain('174,75');
});

it('confirma exclusão e conserva a despesa se o servidor falhar', async () => {
  api.remove.mockRejectedValue(new Error('Não foi possível excluir.'));
  await show();
  await button('Excluir').trigger('click');
  expect(api.remove).not.toHaveBeenCalled();
  await button('Confirmar exclusão').trigger('click');
  await flushPromises();
  expect(api.remove).toHaveBeenCalledWith('7', 3);
  expect(view.get('[role="alert"]').text()).toContain('Não foi possível excluir.');
  expect(view.get('.expense').text()).toContain('Hotel Serra');
});
