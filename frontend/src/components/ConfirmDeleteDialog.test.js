import { describe, expect, it } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import ConfirmDeleteDialog from './ConfirmDeleteDialog.vue';

describe('ConfirmDeleteDialog', () => {
  it('mostra a viagem e cancela sem confirmar', async () => {
    const wrapper = mount(ConfirmDeleteDialog, { props: { label: 'Aparecida' }, attachTo: document.body });
    await flushPromises();
    expect(wrapper.find('[role="alertdialog"]').attributes('aria-modal')).toBe('true');
    expect(wrapper.text()).toContain('Aparecida');
    expect(document.activeElement.textContent).toBe('Cancelar');
    await wrapper.findAll('button')[0].trigger('click');
    expect(wrapper.emitted('cancel')).toHaveLength(1);
    expect(wrapper.emitted('confirm')).toBeUndefined();
    wrapper.unmount();
  });
  it('confirma apenas depois de clicar na ação destrutiva', async () => {
    const wrapper = mount(ConfirmDeleteDialog, { props: { label: 'Aparecida' } });
    await wrapper.findAll('button')[1].trigger('click');
    expect(wrapper.emitted('confirm')).toHaveLength(1);
  });
});
