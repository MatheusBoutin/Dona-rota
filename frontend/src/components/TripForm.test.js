import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import TripForm from './TripForm.vue';

describe('TripForm', () => {
  it('permite criar uma viagem sem preencher campos', async () => {
    const wrapper = mount(TripForm);
    await wrapper.find('form').trigger('submit');
    expect(wrapper.emitted('submit')[0][0]).toEqual({ destination: null, travelDate: null, seatCapacity: null, defaultPassengerAmount: null, fundraisingGoal: null, busType: 'single', lowerDeckSeats: null, upperDeckSeats: null });
  });
  it('carrega dados para edição e permite limpar campos', async () => {
    const wrapper = mount(TripForm, { props: { mode: 'edit', trip: { destination: 'Aparecida', travelDate: '2026-12-01', seatCapacity: 40, fundraisingGoal: '100.00' } } });
    expect(wrapper.find('#destination').element.value).toBe('Aparecida');
    await wrapper.find('#destination').setValue('');
    await wrapper.find('#seatCapacity').setValue('45');
    await wrapper.find('form').trigger('submit');
    expect(wrapper.emitted('submit')[0][0]).toEqual({ destination: null, travelDate: '2026-12-01', seatCapacity: 45, defaultPassengerAmount: null, fundraisingGoal: '100.00', busType: 'single', lowerDeckSeats: null, upperDeckSeats: null });
  });
  it('cancela sem enviar alteração', async () => {
    const wrapper = mount(TripForm, { props: { mode: 'edit', trip: {} } });
    await wrapper.find('button[type="button"]').trigger('click');
    expect(wrapper.emitted('cancel')).toHaveLength(1);
    expect(wrapper.emitted('submit')).toBeUndefined();
  });
  it('distribui automaticamente as poltronas entre dois andares', async () => {
    const wrapper = mount(TripForm);
    await wrapper.find('#seatCapacity').setValue('64');
    await wrapper.find('input[value="double"]').setValue();
    await wrapper.find('form').trigger('submit');
    expect(wrapper.emitted('submit')[0][0]).toMatchObject({ busType: 'double', seatCapacity: 64, lowerDeckSeats: 32, upperDeckSeats: 32 });
  });
  it('aceita valor padrão e meta sem exigir ambos', async () => {
    const wrapper = mount(TripForm);
    await wrapper.find('#defaultPassengerAmount').setValue('125,50');
    await wrapper.find('form').trigger('submit');
    expect(wrapper.emitted('submit')[0][0]).toMatchObject({ defaultPassengerAmount: '125.50', fundraisingGoal: null });
  });
});
