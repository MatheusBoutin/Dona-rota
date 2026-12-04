import { expect, test } from 'vitest';
import { mount } from '@vue/test-utils';
import BusMap from './BusMap.vue';

const items = [
  { type: 'seat', x: 0, y: 2, number: 1 },
  { type: 'seat', x: 4, y: 2, number: 2 },
  { type: 'seat', x: 0, y: 3, number: 3 },
  { type: 'seat', x: 4, y: 3, number: 4 },
  { type: 'aisle', x: 2, y: 2 },
  { type: 'aisle', x: 2, y: 3 },
];

test('mostra um corredor único entre as fileiras e mantém poltronas clicáveis', async () => {
  const wrapper = mount(BusMap, { props: { items, bySeat: new Map(), editing: false } });
  expect(wrapper.findAll('.aisle')).toHaveLength(1);
  expect(wrapper.find('.aisle').attributes('style')).toContain('grid-row: 3 / 5');
  expect(wrapper.find('.aisle').attributes('style')).toContain('grid-column: 3');
  expect(wrapper.findAll('button.seat')).toHaveLength(4);
  await wrapper.find('button.seat').trigger('click');
  expect(wrapper.emitted('choose')[0][0]).toBe(1);
  expect(wrapper.find('.aisle').element.tagName).toBe('DIV');
});

test('no modo de layout o corredor é um item estrutural selecionável', async () => {
  const wrapper = mount(BusMap, { props: { items, bySeat: new Map(), editing: true } });
  expect(wrapper.findAll('.aisle')).toHaveLength(1);
  await wrapper.find('button.aisle').trigger('click');
  expect(wrapper.emitted('selectItem')[0][0]).toEqual(items[4]);
});

test('identifica o mapa do ônibus', () => {
  const wrapper = mount(BusMap, { props: { items, bySeat: new Map() } });
  expect(wrapper.find('h2').text()).toBe('Mapa do ônibus');
});

test('bloco longo ocupa duas colunas livres sem mudar a posição dos assentos', () => {
  const driver = { type: 'driver', x: 0, y: 0 };
  const wrapper = mount(BusMap, { props: { items: [driver, ...items], bySeat: new Map() } });
  expect(wrapper.find('.structure.driver').attributes('style')).toContain('grid-column: 1 / span 2');
  expect(wrapper.findAll('button.seat')).toHaveLength(4);
});
