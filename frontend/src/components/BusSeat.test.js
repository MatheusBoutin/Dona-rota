import { expect, test } from 'vitest';
import { mount } from '@vue/test-utils';
import BusSeat from './BusSeat.vue';

test('poltrona SVG preserva nome acessível, estados e clique', async () => {
  const wrapper = mount(BusSeat, { props: { number: 49, state: 'reserved' } });
  expect(wrapper.find('svg').exists()).toBe(true);
  expect(wrapper.findAll('rect.arm')).toHaveLength(2);
  expect(wrapper.find('button').attributes('aria-label')).toBe('Poltrona 49, reservada');
  await wrapper.find('button').trigger('click');
  expect(wrapper.emitted('choose')).toHaveLength(1);
  await wrapper.setProps({ state: 'blocked' });
  expect(wrapper.find('button').classes()).toContain('blocked');
});
