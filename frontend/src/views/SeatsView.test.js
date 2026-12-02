import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import SeatsView from './SeatsView.vue';

const records = vi.hoisted(() => ({ passengers: [], states: [], layout: null, tripCapacity: 40, move: vi.fn(), create: vi.fn(), undo: vi.fn(), people: vi.fn(), suggestions: vi.fn() }));
vi.mock('vue-router', () => ({ useRoute: () => ({ params: { id: '1' } }) }));
vi.mock('../services/tripsApi.js', () => ({ tripsApi: { get: async () => ({ id: 1, seatCapacity: records.tripCapacity, busType: records.layout.floors === 2 ? 'double' : 'single' }) } }));
vi.mock('../services/layoutApi.js', () => ({ layoutApi: { get: async () => records.layout } }));
vi.mock('../services/peopleApi.js', () => ({ peopleApi: { list: records.people, suggestions: records.suggestions } }));
vi.mock('../services/passengersApi.js', () => ({ passengersApi: {
  list: async () => records.passengers.map(person => ({ ...person, attachments: [] })),
  states: async () => records.states,
  move: (...args) => records.move(...args),
  create: (...args) => records.create(...args),
  undo: (...args) => records.undo(...args),
} }));
vi.mock('../services/financeApi.js', () => ({ financeApi: { get: async () => ({ passengerId: 1, tripId: 1, agreedAmount: '100.00', complimentary: false, totalPaid: '20.00', balance: '80.00', status: 'Parcial', progress: 20, payments: [] }) } }));

describe('gerenciamento visual das poltronas', () => {
  afterEach(() => vi.unstubAllGlobals());
  beforeEach(() => {
    records.tripCapacity = 40;
    records.passengers = [{ id: 1, name: 'Ana', seatNumber: 1, agreedAmount: '20.00' }, { id: 2, name: 'Bia', seatNumber: 2, agreedAmount: null }];
    records.states = [];
    records.people.mockReset().mockResolvedValue([]);
    records.suggestions.mockReset().mockResolvedValue([]);
    records.layout = { floors: 2, items: [
      { type: 'seat', floor: 0, x: 0, y: 0, number: 1 }, { type: 'seat', floor: 0, x: 1, y: 0, number: 2 },
      { type: 'seat', floor: 1, x: 0, y: 0, number: 21 },
    ] };
    records.move.mockReset().mockImplementation(async (_trip, id, seat) => {
      const source = records.passengers.find(person => person.id === id);
      const other = records.passengers.find(person => person.seatNumber === seat);
      if (other) other.seatNumber = source.seatNumber;
      source.seatNumber = seat;
      return { ...source, moveId: 99 };
    });
    records.create.mockReset().mockImplementation(async (_trip, seat, data) => { const passenger = { id: 3, seatNumber: seat, ...data }; records.passengers.push(passenger); return passenger; });
    records.undo.mockReset().mockImplementation(async () => { records.passengers[0].seatNumber = 1; return records.passengers[0]; });
    Element.prototype.scrollIntoView = vi.fn();
    vi.stubGlobal('confirm', vi.fn(() => true));
  });

  it('move por seleção entre andares e atualiza a ocupação', async () => {
    const view = mount(SeatsView, { global: { stubs: { RouterLink: true } } });
    await flushPromises();
    await view.find('.passenger-entry').trigger('click');
    await view.findAll('#seat-details button').find(button => button.text().includes('Escolher poltrona')).trigger('click');
    await view.find('.floor-selector button:first-child').trigger('click');
    await view.find('button[aria-label^="Poltrona 21"]').trigger('click');
    await view.find('#seat-details .button.primary').trigger('click');
    await flushPromises();
    expect(records.move).toHaveBeenCalledWith('1', 1, 21, null);
    expect(view.text()).toContain('1 de 1 poltronas ocupadas neste piso');
    expect(view.text()).toContain('Desfazer');
  });

  it('confirma troca de duas poltronas ocupadas', async () => {
    const view = mount(SeatsView, { global: { stubs: { RouterLink: true } } });
    await flushPromises();
    await view.find('.passenger-entry').trigger('click');
    await view.findAll('#seat-details button').find(button => button.text().includes('Escolher poltrona')).trigger('click');
    await view.find('button[aria-label^="Poltrona 2"]').trigger('click');
    await view.find('#seat-details .button.primary').trigger('click');
    await flushPromises();
    expect(view.find('[role="dialog"]').exists()).toBe(true);
    await view.find('#confirm-swap').trigger('click');
    await flushPromises();
    expect(records.move).toHaveBeenCalledWith('1', 1, 2, 2);
    expect(records.passengers.map(person => person.seatNumber)).toEqual([2, 1]);
  });

  it('move por ponteiro para uma poltrona livre sem abrir edição', async () => {
    const view = mount(SeatsView, { global: { stubs: { RouterLink: true } } });
    await flushPromises();
    let hovered = view.find('button[aria-label^="Poltrona 1,"]').element;
    document.elementFromPoint = vi.fn(() => hovered);
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    await view.find('button[aria-label^="Poltrona 1,"]').trigger('pointerdown', { pointerId: 1, isPrimary: true, button: 0, clientX: 20, clientY: 20 });
    window.dispatchEvent(Object.assign(new Event('pointermove'), { pointerId: 1, clientX: 40, clientY: 40 }));
    await view.find('.floor-selector button:first-child').trigger('click');
    hovered = view.find('button[aria-label^="Poltrona 21"]').element;
    window.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 1, clientX: 40, clientY: 40 }));
    await flushPromises();
    expect(records.move).toHaveBeenCalledWith('1', 1, 21, null);
    expect(view.find('#seat-details').exists()).toBe(false);
  });

  it('abre cadastro somente ao clicar em poltrona livre', async () => {
    const view = mount(SeatsView, { global: { stubs: { RouterLink: true } } });
    await flushPromises();
    expect(view.text()).not.toContain('Adicionar por poltrona');
    expect(view.text()).not.toContain('Adicionar sem poltrona');
    await view.find('.floor-selector button:first-child').trigger('click');
    await view.find('button[aria-label^="Poltrona 21"]').trigger('click');
    await view.findAll('#seat-details button').find(button => button.text() === 'Novo passageiro').trigger('click');
    expect(view.find('#passenger-name').exists()).toBe(true);
    await view.find('#passenger-name').setValue('Maria');
    await view.find('#seat-details form').trigger('submit');
    await flushPromises();
    expect(records.create).toHaveBeenCalledWith('1', 21, expect.objectContaining({ name: 'Maria' }));
    expect(view.text()).toContain('1 de 1 poltronas ocupadas neste piso');
    expect(view.find('.passenger-list').text()).toContain('21—Maria');
  });

  it('vincula o cadastro existente à poltrona escolhida', async () => {
    records.people.mockResolvedValue([{ id: 9, name: 'Maria Lima', phone: '123456789' }]);
    const view = mount(SeatsView, { global: { stubs: { RouterLink: true } } });
    await flushPromises();
    await view.find('.floor-selector button:first-child').trigger('click');
    await view.find('button[aria-label^="Poltrona 21"]').trigger('click');
    await view.findAll('#seat-details button').find(button => button.text() === 'Já cadastrado').trigger('click');
    await flushPromises();
    await view.get('#seat-details .passenger-entry').trigger('click');
    await flushPromises();
    expect(records.create).toHaveBeenCalledWith('1', 21, { personId: 9 });
    view.unmount();
  });

  it('mostra dados pessoais e pagamentos em abas da poltrona ocupada', async () => {
    const view = mount(SeatsView, { global: { stubs: { RouterLink: true } } });
    await flushPromises();
    await view.find('[data-seat-number="1"]').trigger('click');
    expect(view.find('[role="dialog"]').exists()).toBe(true);
    expect(view.findAll('[role="tab"]').map(tab => tab.text())).toEqual(['Dados pessoais', 'Pagamentos']);
    await view.findAll('[role="tab"]')[1].trigger('click');
    await flushPromises();
    expect(view.find('.financial-summary').text()).toContain('R$ 80,00');
    expect(view.find('#passenger-name').exists()).toBe(false);
  });

  it('arrasta da 01 para 42 e atualiza lista, ocupação e notificação', async () => {
    records.tripCapacity = 68;
    records.layout = { floors: 1, items: [1, 2, 42, 68].map((number, index) => ({ type: 'seat', floor: 0, x: index % 2, y: Math.floor(index / 2), number })) };
    const view = mount(SeatsView, { global: { stubs: { RouterLink: true } } });
    await flushPromises();
    let hovered = view.find('[data-seat-number="1"]').element;
    document.elementFromPoint = () => hovered;
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    await view.find('[data-seat-number="1"]').trigger('pointerdown', { pointerId: 5, isPrimary: true, button: 0, clientX: 20, clientY: 20 });
    hovered = view.find('[data-seat-number="42"]').element;
    window.dispatchEvent(Object.assign(new Event('pointermove'), { pointerId: 5, clientX: 40, clientY: 40 }));
    await flushPromises();
    expect(view.find('[data-seat-number="42"]').classes()).toContain('drag-valid');
    window.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 5, clientX: 40, clientY: 40 }));
    await flushPromises();
    expect(records.move).toHaveBeenCalledWith('1', 1, 42, null);
    expect(view.find('.passenger-list').text()).toContain('42—Ana');
    expect(view.text()).toContain('2 de 4 poltronas ocupadas');
    expect(view.find('.move-notice').text()).toContain('Ana foi movido para a poltrona 42');
    view.unmount();
    const reloaded = mount(SeatsView, { global: { stubs: { RouterLink: true } } });
    await flushPromises();
    expect(reloaded.find('.passenger-list').text()).toContain('42—Ana');
  });

  it('rola durante arrasto longo da 01 para 68', async () => {
    records.tripCapacity = 68;
    records.layout = { floors: 1, items: [1, 2, 68].map((number, index) => ({ type: 'seat', floor: 0, x: index, y: index, number })) };
    const view = mount(SeatsView, { global: { stubs: { RouterLink: true } } });
    await flushPromises();
    let hovered = view.find('[data-seat-number="1"]').element, frame;
    document.elementFromPoint = () => hovered;
    vi.stubGlobal('requestAnimationFrame', vi.fn(callback => { frame = callback; return 1; }));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    vi.stubGlobal('scrollBy', vi.fn());
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 600 });
    await view.find('[data-seat-number="1"]').trigger('pointerdown', { pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, clientX: 20, clientY: 20 });
    hovered = view.find('[data-seat-number="68"]').element;
    window.dispatchEvent(Object.assign(new Event('pointermove'), { pointerId: 7, clientX: 40, clientY: 585 }));
    frame();
    expect(window.scrollBy).toHaveBeenCalled();
    window.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 7, clientX: 40, clientY: 585 }));
    await flushPromises();
    expect(records.move).toHaveBeenCalledWith('1', 1, 68, null);
  });

  it('cancela a troca e rejeita destino bloqueado sem alterar passageiros', async () => {
    records.layout.items.push({ type: 'seat', floor: 0, x: 3, y: 0, number: 3 });
    records.states = [{ seatNumber: 3, status: 'blocked' }];
    const view = mount(SeatsView, { global: { stubs: { RouterLink: true } } });
    await flushPromises();
    document.elementFromPoint = () => view.find('[data-seat-number="3"]').element;
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    await view.find('[data-seat-number="1"]').trigger('pointerdown', { pointerId: 8, isPrimary: true, button: 0, clientX: 20, clientY: 20 });
    window.dispatchEvent(Object.assign(new Event('pointermove'), { pointerId: 8, clientX: 40, clientY: 40 }));
    await flushPromises();
    expect(view.find('[data-seat-number="3"]').classes()).toContain('drag-invalid');
    window.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 8, clientX: 40, clientY: 40 }));
    expect(records.move).not.toHaveBeenCalled();
    await view.find('.passenger-entry').trigger('click');
    await view.findAll('#seat-details button').find(button => button.text().includes('Escolher poltrona')).trigger('click');
    await view.find('[data-seat-number="2"]').trigger('click');
    await view.find('#seat-details .button.primary').trigger('click');
    await view.find('.swap-dialog .button.subtle').trigger('click');
    expect(records.move).not.toHaveBeenCalled();
    await view.find('#target-seat').setValue('3');
    await view.find('#seat-details .button.primary').trigger('click');
    expect(records.move).not.toHaveBeenCalled();
    expect(view.find('[role="alert"]').text()).toContain('reservada ou bloqueada');
  });

  it('restaura os dados após falha da API e desfaz apenas o movimento exibido', async () => {
    const view = mount(SeatsView, { global: { stubs: { RouterLink: true } } });
    await flushPromises();
    records.move.mockRejectedValueOnce(new Error('Falha ao salvar.'));
    await view.find('.passenger-entry').trigger('click');
    await view.findAll('#seat-details button').find(button => button.text().includes('Escolher poltrona')).trigger('click');
    await view.find('.floor-selector button:first-child').trigger('click');
    await view.find('[data-seat-number="21"]').trigger('click');
    await view.find('#seat-details .button.primary').trigger('click');
    await flushPromises();
    expect(view.find('[role="alert"]').text()).toContain('Falha ao salvar');
    expect(view.find('.passenger-list').text()).toContain('01—Ana');
    await view.find('#seat-details .button.primary').trigger('click');
    await flushPromises();
    expect(view.find('.move-notice').exists()).toBe(true);
    await view.find('.move-notice button').trigger('click');
    await flushPromises();
    expect(records.undo).toHaveBeenCalledWith('1', 99);
    expect(view.find('.passenger-list').text()).toContain('01—Ana');
    expect(view.find('.move-notice').exists()).toBe(false);
  });
});
