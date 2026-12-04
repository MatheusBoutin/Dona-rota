import { mount, flushPromises } from '@vue/test-utils';
import { reactive } from 'vue';
import { beforeEach, expect, it, vi } from 'vitest';
import PaymentsView from './PaymentsView.vue';

const fixture = vi.hoisted(() => ({ params: {}, list: vi.fn(), overview: vi.fn(), issueReceipt: vi.fn() }));
vi.mock('vue-router', () => ({ useRoute: () => ({ params: fixture.params }) }));
vi.mock('../services/financeApi.js', () => ({ financeApi: {
  list: fixture.list, overview: fixture.overview, issueReceipt: fixture.issueReceipt,
  receiptUrl: (_trip, _person, id) => '/receipts/' + id + '.pdf',
} }));
const state = { agreedAmount: '100.00', totalPaid: '30.00', balance: '70.00', excess: '0.00', status: 'Parcial' };
const ana = { id: 1, name: 'Ana Álvares', seatNumber: 7, summary: state };
const guest = { id: 2, name: 'Bia Mendes', seatNumber: 12, summary: { ...state, status: 'Quitado', needsReview: true } };
beforeEach(() => {
  fixture.params = reactive({ id: '2' });
  fixture.list.mockResolvedValue({ trip: { id: 2, destination: 'Paraty' }, passengers: [ana, guest] });
  fixture.issueReceipt.mockReset().mockResolvedValue({ id: 'recibo' });
});
const stubs = { RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } };

it('pesquisa por nome ou poltrona e filtra pela situação financeira', async () => {
  const view = mount(PaymentsView, { global: { stubs } });
  await flushPromises();
  expect(view.findAll('tbody tr')).toHaveLength(2);
  await view.get('input[type="search"]').setValue('alvares');
  expect(view.get('tbody a').attributes('href')).toBe('/viagens/2/pagamentos/1');
  await view.get('input[type="search"]').setValue('012');
  expect(view.get('tbody').text()).toContain('Bia Mendes');
  await view.get('select').setValue('Parcial');
  expect(view.text()).toContain('Nenhum passageiro encontrado');
  await view.get('select').setValue('review');
  expect(view.get('tbody').text()).toContain('Conferência financeira pendente');
});

it('mostra os dois blocos, preserva registros antigos e emite recibos', async () => {
  fixture.params.passengerId = '1';
  const finance = { ...state, progress: 30, complimentary: false, payments: [{ id: 7, amount: '30.00', paidOn: '2026-12-01', method: 'PIX' }] };
  fixture.overview.mockResolvedValue({ ...ana, summary: { ...state, needsReview: true }, bus: finance,
    hotel: { ...finance, rate: 'full', payments: [] }, legacy: finance });
  const view = mount(PaymentsView, { global: { stubs } });
  await flushPromises();
  expect(view.findAll('.finance-grid h2').map(node => node.text())).toEqual(['Ônibus', 'Hotel']);
  expect(view.text()).toContain('Registros a regularizar');
  await view.get('.receipts input').setValue(' Maria ');
  await view.get('[aria-label="Ônibus"] .payment-list button').trigger('click');
  await flushPromises();
  expect(fixture.issueReceipt).toHaveBeenLastCalledWith('2', '1', { paymentId: 7, receivedBy: 'Maria' });
  expect(view.get('.receipt-result a').attributes('href')).toBe('/receipts/recibo.pdf');
  for (const [index, scope] of ['bus', 'hotel', 'complete'].entries()) {
    await view.findAll('.receipts button')[index].trigger('click');
    await flushPromises();
    expect(fixture.issueReceipt).toHaveBeenLastCalledWith('2', '1', { scope, receivedBy: 'Maria' });
  }
});
