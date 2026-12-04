import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import TripForm from './TripForm.vue';

describe('TripForm', () => {
  it('permite criar uma viagem sem preencher campos', async () => {
    const wrapper = mount(TripForm);
    await wrapper.find('form').trigger('submit');
    expect(wrapper.emitted('submit')[0][0]).toEqual({ destination: null, travelDate: null, seatCapacity: null, defaultBusAmount: null, defaultHotelAmount: null, fundraisingGoal: null });
  });
  it('carrega dados para edição e permite limpar campos', async () => {
    const wrapper = mount(TripForm, { props: { mode: 'edit', trip: { destination: 'Aparecida', travelDate: '2026-12-01', seatCapacity: 40, fundraisingGoal: '100.00' } } });
    expect(wrapper.find('#destination').element.value).toBe('Aparecida');
    await wrapper.find('#destination').setValue('');
    await wrapper.find('#seatCapacity').setValue('45');
    await wrapper.find('form').trigger('submit');
    expect(wrapper.emitted('submit')[0][0]).toEqual({ destination: null, travelDate: '2026-12-01', seatCapacity: 45, defaultBusAmount: null, defaultHotelAmount: null, fundraisingGoal: '100.00', defaultsMode: 'new' });
  });
  it('cancela sem enviar alteração', async () => {
    const wrapper = mount(TripForm, { props: { mode: 'edit', trip: {} } });
    await wrapper.find('button[type="button"]').trigger('click');
    expect(wrapper.emitted('cancel')).toHaveLength(1);
    expect(wrapper.emitted('submit')).toBeUndefined();
  });
  it('envia somente a capacidade para configurar o ônibus', async () => {
    const wrapper = mount(TripForm);
    await wrapper.find('#seatCapacity').setValue('64');
    expect(wrapper.find('input[type="radio"]').exists()).toBe(false);
    await wrapper.find('form').trigger('submit');
    expect(wrapper.emitted('submit')[0][0]).toEqual({ destination: null, travelDate: null, seatCapacity: 64, defaultBusAmount: null, defaultHotelAmount: null, fundraisingGoal: null });
  });
  it('aceita valor padrão e meta sem exigir ambos', async () => {
    const wrapper = mount(TripForm);
    await wrapper.find('#defaultBusAmount').setValue('125,50');
    await wrapper.get('#defaultHotelAmount').setValue('74,51');
    expect(wrapper.get('output').text()).toMatch(/200,01/);
    await wrapper.find('form').trigger('submit');
    expect(wrapper.emitted('submit')[0][0]).toMatchObject({ defaultBusAmount: '125.50', defaultHotelAmount: '74.51', fundraisingGoal: null });
  });
});
