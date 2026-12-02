import { afterEach, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import PeopleView from './PeopleView.vue';
import { peopleApi as api } from '../services/peopleApi.js';

vi.mock('../services/peopleApi.js', () => ({ peopleApi: { list: vi.fn(), get: vi.fn(), update: vi.fn() } }));
let view;
afterEach(() => { view?.unmount(); vi.resetAllMocks(); });

it('pesquisa, consulta histórico e atualiza os dados pessoais', async () => {
  const person = { id: 4, name: 'Ana Lima', cpf: '00123456789', history: [{ tripId: 9, destination: 'Serra', seatNumber: 3, travelDate: '2026-12-01' }] };
  api.list.mockResolvedValue([{ id: 4, name: person.name }]);
  api.get.mockResolvedValue(person);
  api.update.mockResolvedValue({ ...person, name: 'Ana Duarte' });
  view = mount(PeopleView, { global: { stubs: ['RouterLink'] } });
  await flushPromises();
  await view.get('#people-search').setValue('Ana');
  await view.get('form').trigger('submit');
  await flushPromises();
  expect(api.list).toHaveBeenLastCalledWith('Ana');
  await view.get('.lookup li button').trigger('click');
  await flushPromises();
  expect(view.get('.details-panel ul').text()).toContain('Poltrona 3');
  const inputs = view.findAll('.details-panel input');
  expect(inputs[4].element.value).toBe('00123456789');
  await inputs[0].setValue('Ana Duarte');
  await view.get('.details-panel form').trigger('submit');
  await flushPromises();
  expect(api.update).toHaveBeenCalledWith(4, expect.objectContaining({ name: 'Ana Duarte', cpf: '00123456789' }));
  expect(view.get('#registry-name').text()).toBe('Ana Duarte');
});
