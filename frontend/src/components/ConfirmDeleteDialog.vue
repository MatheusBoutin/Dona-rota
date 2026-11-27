<script setup>
import { nextTick, onMounted, onUnmounted, ref } from 'vue';
defineProps({ label: { type: String, required: true }, deleting: Boolean });
const emit = defineEmits(['cancel', 'confirm']);
const dialog = ref(null);
const cancelButton = ref(null);
let previousFocus;
onMounted(async () => { previousFocus = document.activeElement; await nextTick(); cancelButton.value?.focus(); });
onUnmounted(() => previousFocus?.focus?.());
function keydown(event) {
  if (event.key === 'Escape') { event.preventDefault(); emit('cancel'); }
  if (event.key !== 'Tab') return;
  const controls = [...dialog.value.querySelectorAll('button:not([disabled])')];
  const first = controls[0], last = controls.at(-1);
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}
</script>
<template>
  <div class="overlay" @keydown="keydown">
    <div ref="dialog" class="dialog card" role="alertdialog" aria-modal="true" aria-labelledby="delete-title" aria-describedby="delete-description">
      <h2 id="delete-title">Tem certeza que deseja excluir esta viagem?</h2>
      <p id="delete-description">Você está prestes a excluir a viagem para {{ label }}. Ela deixará de aparecer em suas viagens cadastradas.</p>
      <div class="actions"><button ref="cancelButton" class="button primary" :disabled="deleting" @click="emit('cancel')">Cancelar</button><button class="button danger" :disabled="deleting" @click="emit('confirm')"><span aria-hidden="true">🗑</span> {{ deleting ? 'Excluindo...' : 'Sim, excluir viagem' }}</button></div>
    </div>
  </div>
</template>
