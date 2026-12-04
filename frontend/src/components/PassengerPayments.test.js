import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import PassengerPayments from './PassengerPayments.vue';

const fixture = vi.hoisted(() => ({ state: null, register: vi.fn(), setTerms: vi.fn(), cancel: vi.fn() }));
vi.mock('../services/financeApi.js', () => ({ financeApi: {
  register: (...args) => fixture.register(...args),
  setTerms: (...args) => fixture.setTerms(...args),
  cancel: (...args) => fixture.cancel(...args),
} }));
const base = () => ({ passengerId: 1, tripId: 2, agreedAmount: '100.00', complimentary: false, totalPaid: '0.00', balance: '100.00', status: 'Pendente', progress: 0, payments: [] });
describe('Pagamentos do passageiro', () => {
  afterEach(() => vi.unstubAllGlobals());
  beforeEach(() => {
    fixture.state = base();
    fixture.register.mockReset().mockImplementation(async (_trip, _passenger, payment) => {
      fixture.state.payments.push({ id: fixture.state.payments.length + 1, ...payment, canceledAt: null });
      const total = fixture.state.payments.reduce((sum, item) => sum + Number(item.amount), 0);
      fixture.state.totalPaid = total.toFixed(2);
      fixture.state.balance = (100 - total).toFixed(2);
      fixture.state.status = total === 100 ? 'Quitado' : 'Parcial';
      fixture.state.progress = total;
      return structuredClone(fixture.state);
    });
    fixture.setTerms.mockReset().mockImplementation(async (_trip, _passenger, terms) => ({ ...fixture.state, ...terms, status: terms.complimentary ? 'Cortesia' : terms.agreedAmount == null ? 'Sem valor definido' : 'Pendente' }));
    fixture.cancel.mockReset().mockImplementation(async (_trip, _passenger, id) => { fixture.state.payments.find(item => item.id === id).canceledAt = '2026-11-27'; return structuredClone(fixture.state); });
    vi.stubGlobal('crypto', { randomUUID: () => 'b8f4aeee-c91e-4de8-8c6d-8643cb2e0ee6' });
    vi.stubGlobal('confirm', vi.fn(() => true));
  });
  const mountPanel = async () => { const wrapper = mount(PassengerPayments, { props: { tripId: '2', passengerId: 1, category: 'bus', detail: fixture.state } }); await flushPromises(); return wrapper; };

  it('registra pagamento parcial e mostra prévia do saldo', async () => {
    const panel = await mountPanel();
    await panel.findAll('button').find(button => button.text() === 'Registrar pagamento').trigger('click');
    expect(panel.find('[data-field="payment-date"]').element.value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await panel.find('[data-field="payment-amount"]').setValue('30,50');
    expect(panel.text()).toContain('Saldo após pagamento: R$ 69,50');
    await panel.find('[data-field="payment-method"]').setValue('Dinheiro');
    await panel.find('form.finance-form:last-of-type').trigger('submit');
    await flushPromises();
    expect(fixture.register).toHaveBeenCalledWith('2', 1, expect.objectContaining({ amount: '30.50', method: 'Dinheiro', idempotencyKey: 'b8f4aeee-c91e-4de8-8c6d-8643cb2e0ee6' }), 'bus');
    expect(panel.text()).toContain('Parcial');
    expect(panel.text()).toContain('R$ 30,50');
  });

  it('impede prévia acima do saldo e cancela com confirmação', async () => {
    fixture.state.payments = [{ id: 4, amount: '20.00', method: 'PIX', paidOn: '2026-11-27', notes: null, canceledAt: null }];
    fixture.state.totalPaid = '20.00'; fixture.state.balance = '80.00'; fixture.state.status = 'Parcial';
    const panel = await mountPanel();
    await panel.findAll('button').find(button => button.text() === 'Registrar pagamento').trigger('click');
    await panel.find('[data-field="payment-amount"]').setValue('80.01');
    expect(panel.find('[role="alert"]').text()).toContain('maior que o saldo');
    expect(panel.findAll('form.finance-form')[1].find('button[type="submit"]').attributes('disabled')).toBeDefined();
    await panel.findAll('button').find(button => button.text() === 'Voltar').trigger('click');
    await panel.findAll('button').find(button => button.text() === 'Cancelar pagamento').trigger('click');
    await flushPromises();
    expect(fixture.cancel).toHaveBeenCalledWith('2', 1, 4, 'bus');
    expect(panel.text()).toContain('Cancelado');
  });

  it('mostra cortesia e preço indefinido sem registrar pagamento', async () => {
    fixture.state = { ...base(), agreedAmount: null, balance: null, status: 'Sem valor definido' };
    const panel = await mountPanel();
    expect(panel.text()).toContain('Sem valor definido');
    expect(panel.text()).not.toContain('Registrar pagamento');
    await panel.find('input[type="checkbox"]').setValue(true);
    await panel.find('form.finance-form').trigger('submit');
    await flushPromises();
    expect(fixture.setTerms).toHaveBeenCalledWith('2', 1, { agreedAmount: null, complimentary: true, courtesyNote: null }, 'bus');
    expect(panel.text()).toContain('Cortesia');
  });
  it('mantém o formulário e a chave de reenvio após falha da API', async () => {
    const panel = await mountPanel();
    await panel.findAll('button').find(button => button.text() === 'Registrar pagamento').trigger('click');
    await panel.find('[data-field="payment-amount"]').setValue('15.00');
    fixture.register.mockRejectedValueOnce(new Error('Falha de conexão.'));
    await panel.findAll('form.finance-form')[1].trigger('submit');
    await flushPromises();
    expect(panel.find('[role="alert"]').text()).toContain('Falha de conexão');
    expect(panel.find('[data-field="payment-amount"]').element.value).toBe('15.00');
    await panel.findAll('form.finance-form')[1].trigger('submit');
    await flushPromises();
    expect(fixture.register.mock.calls[0][2].idempotencyKey).toBe(fixture.register.mock.calls[1][2].idempotencyKey);
  });
  it('encaminha a emissão do recibo individual à página de pagamentos', async () => {
    fixture.state.payments = [{ id: 4, amount: '20.00', method: 'PIX', paidOn: '2026-11-27' }];
    const panel = await mountPanel();
    await panel.findAll('button').find(button => button.text() === 'Recibo').trigger('click');
    expect(panel.emitted('receipt')).toEqual([[{ paymentId: 4 }]]);
  });

  it('calcula a meia tarifa sobre a referência e confirma valores excedentes', async () => {
    const detail = { ...base(), totalPaid: '75.00', agreedAmount: '100.01', balance: '25.01', status: 'Parcial',
      rate: 'full', referenceAmount: '100.01', roomId: null };
    const panel = mount(PassengerPayments, { props: { tripId: '2', passengerId: 1, category: 'hotel', detail } });
    await panel.get('select').setValue('half');
    expect(panel.text()).toContain('Valor com meia tarifa: R$ 50,01');
    vi.mocked(window.confirm).mockReturnValueOnce(false);
    await panel.get('form').trigger('submit');
    expect(fixture.setTerms).not.toHaveBeenCalled();
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining('R$ 24,99'));
    await panel.get('form').trigger('submit');
    expect(fixture.setTerms).toHaveBeenCalledWith('2', 1, expect.objectContaining({
      agreedAmount: '100.01', rate: 'half', confirmation: expect.objectContaining({ totalPaid: '75.00', referenceAmount: '100.01' }),
    }), 'hotel');
  });
});
