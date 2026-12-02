import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import LodgingView from './LodgingView.vue';
import { lodgingApi } from '../services/lodgingApi.js';
import { financeApi } from '../services/financeApi.js';

vi.mock('vue-router', () => ({ useRoute: () => ({ params: { id: '7' } }) }));
vi.mock('../services/lodgingApi.js', () => ({
  lodgingApi: { get: vi.fn(), move: vi.fn(), preferences: vi.fn(), saveRoom: vi.fn() },
}));
vi.mock('../services/financeApi.js', () => ({ financeApi: { get: vi.fn() } }));

const state = {
  trip: { id: 7, destination: 'Serra Negra' },
  rooms: [
    { id: 10, label: 'Quarto Azul', capacity: 1, floor: '2' },
    { id: 11, label: 'Quarto Verde', capacity: 1 },
    { id: 12, label: 'Quarto Rosa', capacity: 1 },
  ],
  passengers: [
    { id: 1, name: 'Luísa Borges', roomId: null, lodgingOptOut: false, lodgingNotes: 'Cama baixa' },
    { id: 2, name: 'Ana Mendes', roomId: 10, lodgingOptOut: false },
    { id: 3, name: 'Paulo Alves', roomId: 11, lodgingOptOut: false },
  ],
};

describe('Hospedagem', () => {
  let view;
  const button = label => view.findAll('button').find(item => item.text() === label);
  async function mountState(snapshot) {
    lodgingApi.get.mockResolvedValue(snapshot);
    view = mount(LodgingView, { attachTo: document.body, global: { stubs: ['RouterLink', 'PassengerPayments'] } });
    await flushPromises();
  }
  beforeEach(async () => {
    vi.resetAllMocks();
    await mountState(structuredClone(state));
  });
  afterEach(() => { view?.unmount(); vi.unstubAllGlobals(); });
  async function dragTo(name, selector) {
    const original = document.elementFromPoint;
    document.elementFromPoint = vi.fn(() => view.get(selector).element);
    try {
      await button(name).trigger('pointerdown', { pointerId: 1, isPrimary: true, button: 0, clientX: 20, clientY: 120 });
      window.dispatchEvent(Object.assign(new Event('pointermove'), { pointerId: 1, clientX: 100, clientY: 140 }));
      window.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 1, clientX: 100, clientY: 140 }));
      await flushPromises();
    } finally {
      if (original) document.elementFromPoint = original;
      else delete document.elementFromPoint;
    }
  }

  it('salva um quarto sem número com capacidade inicial de duas pessoas e atualiza a lista', async () => {
    const updated = structuredClone(state);
    updated.rooms.push({ id: 1, number: null, label: null, capacity: 2 });
    lodgingApi.saveRoom.mockResolvedValue(updated);
    await button('Adicionar quarto').trigger('click');
    expect(view.find('.editor input[type="number"]').element.value).toBe('2');
    expect(view.find('.editor').text()).not.toContain('Identificação');
    expect(button('Atualizar hospedagem')).toBeUndefined();
    await view.find('.editor form').trigger('submit');
    await flushPromises();
    expect(lodgingApi.saveRoom).toHaveBeenCalledWith('7', null, { number: '', floor: '', capacity: 2, notes: '' });
    expect(view.find('[data-room-id="1"] h2').text()).toBe('Quarto 01');
    expect(lodgingApi.get).toHaveBeenCalledTimes(1);
  });

  it('confirma troca por clique e mantém as alocações se a API falhar', async () => {
    lodgingApi.move.mockRejectedValue(new Error('O hóspede mudou de quarto.'));
    await button('Ana Mendes').trigger('click');
    const [room] = view.findAll('.editor select');
    await room.setValue('11');
    await view.findAll('.editor select')[1].setValue('3');
    await view.find('.editor form').trigger('submit');
    expect(lodgingApi.move).not.toHaveBeenCalled();
    await button('Confirmar troca').trigger('click');
    await flushPromises();
    expect(lodgingApi.move).toHaveBeenCalledWith('7', 2, { roomId: 11, fromRoomId: 10, swapPassengerId: 3 });
    expect(view.find('[role="alert"]').text()).toBe('O hóspede mudou de quarto.');
    expect(view.find('[data-room-id="10"]').text()).toContain('Ana Mendes');
    expect(view.find('[data-room-id="11"]').text()).toContain('Paulo Alves');
  });

  it('edita as observações sem alterar a categoria do passageiro', async () => {
    const updated = structuredClone(state);
    updated.passengers[0].lodgingNotes = 'Prefere sacada';
    lodgingApi.preferences.mockResolvedValue(updated);
    await view.find('button[aria-label="Observações de hospedagem de Luísa Borges"]').trigger('click');
    expect(view.find('textarea').element.value).toBe('Cama baixa');
    await view.find('textarea').setValue('Prefere sacada');
    await view.find('.editor form').trigger('submit');
    await flushPromises();
    expect(lodgingApi.preferences).toHaveBeenCalledWith('7', 1, { lodgingNotes: 'Prefere sacada' });
    expect(view.get('[data-waiting-drop]').text()).toContain('Luísa Borges');
  });

  it('arrasta entre os dois painéis, inclusive quando um deles está vazio', async () => {
    const optedOut = structuredClone(state);
    optedOut.passengers[0].lodgingOptOut = true;
    financeApi.get.mockResolvedValue({ agreedAmount: null, totalPaid: '0.00' });
    lodgingApi.preferences.mockResolvedValueOnce(optedOut).mockResolvedValueOnce(structuredClone(state));
    expect(view.get('[data-opt-out-drop]').text()).toContain('Nenhum passageiro');
    await dragTo('Luísa Borges', '[data-opt-out-drop] p');
    expect(lodgingApi.preferences).toHaveBeenNthCalledWith(1, '7', 1, { lodgingOptOut: true });
    expect(view.get('[data-opt-out-drop]').text()).toContain('Luísa Borges');
    expect(view.get('[data-waiting-drop]').text()).toContain('Nenhum passageiro');
    await dragTo('Luísa Borges', '[data-waiting-drop] p');
    expect(lodgingApi.preferences).toHaveBeenNthCalledWith(2, '7', 1, { lodgingOptOut: false });
    expect(view.get('[data-waiting-drop]').text()).toContain('Luísa Borges');
  });

  it('pede confirmação antes de liberar vaga e ajustar o valor de hotel', async () => {
    const updated = structuredClone(state);
    Object.assign(updated.passengers[1], { roomId: null, lodgingOptOut: true });
    financeApi.get.mockResolvedValue({ agreedAmount: '50.00', totalPaid: '25.00' });
    lodgingApi.preferences.mockResolvedValue(updated);
    await button('Ana Mendes').trigger('click');
    await button('Não utilizará hotel').trigger('click');
    await flushPromises();
    expect(lodgingApi.preferences).not.toHaveBeenCalled();
    expect(view.get('.editor').text()).toContain('A vaga em Quarto Azul será liberada.');
    expect(view.get('.editor').text()).toContain('25,00');
    await button('Confirmar que não utilizará hotel').trigger('click');
    await flushPromises();
    expect(lodgingApi.preferences).toHaveBeenCalledWith('7', 2, {
      lodgingOptOut: true, confirmation: { roomId: 10, agreedAmount: '50.00', totalPaid: '25.00' },
    });
    expect(view.get('[data-room-id="10"] .free').exists()).toBe(true);
    expect(view.get('[data-opt-out-drop]').text()).toContain('Ana Mendes');
  });

  it('arrasta um passageiro da fila para uma vaga livre', async () => {
    const updated = structuredClone(state);
    updated.passengers[0].roomId = 12;
    lodgingApi.move.mockResolvedValue(updated);
    await dragTo('Luísa Borges', '[data-room-id="12"] .free');
    expect(lodgingApi.move).toHaveBeenCalledWith('7', 1, { roomId: 12, fromRoomId: null, swapPassengerId: null });
    expect(view.find('[data-room-id="12"]').text()).toContain('Luísa Borges');
  });

  it('retira um hóspede arrastando para a fila vazia', async () => {
    view.unmount();
    const initial = structuredClone(state);
    initial.passengers[0].roomId = 12;
    await mountState(initial);
    expect(view.get('[data-waiting-drop]').text()).toContain('Nenhum passageiro aguardando.');
    const updated = structuredClone(initial);
    updated.passengers[0].roomId = null;
    lodgingApi.move.mockResolvedValue(updated);
    await dragTo('Luísa Borges', '[data-waiting-drop] p');
    expect(lodgingApi.move).toHaveBeenCalledWith('7', 1, { roomId: null, fromRoomId: 12, swapPassengerId: null });
    expect(view.get('[data-waiting-drop]').text()).toContain('Luísa Borges');
    expect(view.get('[data-room-id="12"] .free').text()).toContain('Vaga livre');
    expect(view.findAll('.indicators dd').map(item => item.text())).toEqual(['3', '2', '1', '1', '0']);
  });

  it('arrasta diretamente de um quarto para outro com vaga', async () => {
    const updated = structuredClone(state);
    updated.passengers[1].roomId = 12;
    lodgingApi.move.mockResolvedValue(updated);
    await dragTo('Ana Mendes', '[data-room-id="12"] .free');
    expect(lodgingApi.move).toHaveBeenCalledWith('7', 2, { roomId: 12, fromRoomId: 10, swapPassengerId: null });
    expect(view.get('[data-room-id="12"]').text()).toContain('Ana Mendes');
    expect(view.get('[data-room-id="10"] .free').text()).toContain('Vaga livre');
  });

  it('retira pelo X e só altera a interface após sucesso na API', async () => {
    const remove = () => view.get('[aria-label="Retirar Ana Mendes do quarto"]').trigger('click');
    lodgingApi.move.mockRejectedValueOnce(new Error('Não foi possível retirar.'));
    await remove();
    await flushPromises();
    expect(view.get('[role="alert"]').text()).toBe('Não foi possível retirar.');
    expect(view.get('[data-room-id="10"]').text()).toContain('Ana Mendes');
    expect(view.findAll('.indicators dd').map(item => item.text())).toEqual(['3', '2', '1', '1', '0']);

    const updated = structuredClone(state);
    updated.passengers[1].roomId = null;
    lodgingApi.move.mockResolvedValue(updated);
    await remove();
    await flushPromises();
    expect(lodgingApi.move).toHaveBeenLastCalledWith('7', 2, { roomId: null, fromRoomId: 10, swapPassengerId: null });
    expect(view.get('[data-waiting-drop]').text()).toContain('Ana Mendes');
    expect(view.findAll('.indicators dd').map(item => item.text())).toEqual(['3', '1', '2', '2', '0']);
  });
});
