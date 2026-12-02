<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { fetchReport } from '../services/reportsApi.js';
import { onLodgingChange } from '../services/lodgingApi.js';

const reports = [
  ['passengers', 'Lista de passageiros'], ['map', 'Mapa do ônibus'],
  ['finance', 'Relatório financeiro'], ['pending', 'Pagamentos pendentes'],
  ['history', 'Histórico de pagamentos'], ['boarding', 'Lista de embarque'],
  ['documents', 'Relatório de documentos'], ['missing', 'Documentação pendente'],
  ['lodging', 'Relação de quartos'],
  ['closing', 'Fechamento financeiro'],
];
const route = useRoute();
const selected = ref(reports[0]), sort = ref('seat'), scope = ref('complete');
const includePreferences = ref(false);
const preview = ref(''), error = ref(''), busy = ref(false);
const sortable = computed(() => ['passengers', 'documents'].includes(selected.value[0]));
const financial = computed(() => selected.value[0] === 'finance');
const filename = computed(() => ['dona-rota', route.params.id, selected.value[0], ...(financial.value ? [scope.value] : [])].join('-'));
let request;
function clear() {
  request?.abort();
  request = undefined;
  busy.value = false;
  if (preview.value) URL.revokeObjectURL(preview.value);
  preview.value = '';
  error.value = '';
}
watch([selected, sort, scope, includePreferences, () => route.params.id], clear, { flush: 'sync' });
let stopWatchingLodging;
function refreshLodgingPreview() {
  if (selected.value[0] !== 'lodging' || (!preview.value && !busy.value)) return;
  clear();
  generate('pdf');
}
onMounted(() => {
  stopWatchingLodging = onLodgingChange(tripId => {
    if (tripId === String(route.params.id)) refreshLodgingPreview();
  });
  window.addEventListener('focus', refreshLodgingPreview);
});
onBeforeUnmount(() => {
  stopWatchingLodging?.();
  window.removeEventListener('focus', refreshLodgingPreview);
  clear();
});

async function generate(format) {
  if (busy.value) return;
  if (format === 'pdf') clear();
  const controller = new AbortController();
  request = controller;
  busy.value = true;
  error.value = '';
  try {
    const id = route.params.id;
    const type = selected.value[0];
    const blob = await fetchReport({
      id, type, sort: sortable.value ? sort.value : 'seat', format, scope: financial.value ? scope.value : undefined,
      includePreferences: type === 'lodging' && includePreferences.value, signal: controller.signal,
    });
    if (controller.signal.aborted) return;
    const url = URL.createObjectURL(blob);
    if (format === 'pdf') preview.value = url;
    else {
      const link = document.createElement('a');
      link.href = url;
      link.download = filename.value + '.xlsx';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    }
  } catch (cause) {
    if (!controller.signal.aborted) error.value = cause.message;
  } finally {
    if (request === controller) busy.value = false;
  }
}
</script>

<template>
  <main class="container">
    <RouterLink class="back-link" :to="'/viagens/' + route.params.id">← Voltar para a viagem</RouterLink>
    <header class="page-heading"><h1>Relatórios</h1></header>
    <div class="reports" role="group" aria-label="Tipo de relatório">
      <button v-for="report in reports" :key="report[0]" type="button" class="card report"
        :aria-pressed="report[0] === selected[0]" @click="selected = report">{{ report[1] }}</button>
    </div>
    <section class="card report-panel">
      <h2>{{ selected[1] }}</h2>
      <form @submit.prevent="generate('pdf')">
        <template v-if="financial">
          <label for="finance-scope">Categoria</label>
          <select id="finance-scope" v-model="scope" class="select-field">
            <option value="bus">Ônibus</option><option value="hotel">Hotel</option><option value="complete">Completo</option>
          </select>
        </template>
        <template v-if="sortable">
          <label for="report-order">Ordenar por</label>
          <select id="report-order" v-model="sort" class="select-field">
            <option value="seat">Número da poltrona</option><option value="name">Ordem alfabética</option>
          </select>
        </template>
        <label v-if="selected[0] === 'lodging'" class="preferences">
          <input v-model="includePreferences" type="checkbox" /> Incluir observações individuais (uso interno)
        </label>
        <div class="actions">
          <button class="button primary" type="submit" :disabled="busy">{{ busy ? 'Gerando…' : 'Visualizar PDF' }}</button>
          <template v-if="preview">
            <a class="button subtle" :href="preview" :download="filename + '.pdf'">Baixar PDF</a>
            <a class="button subtle" :href="preview" target="_blank" rel="noopener">Abrir PDF para imprimir</a>
            <button v-if="selected[0] !== 'map'" class="button subtle" type="button" :disabled="busy" @click="generate('xlsx')">Baixar Excel</button>
          </template>
        </div>
      </form>
      <p v-if="error" class="notice error" role="alert">{{ error }}</p>
      <iframe v-if="preview" :src="preview" :title="selected[1] + ' em PDF'" />
    </section>
  </main>
</template>

<style scoped>
.reports{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:.75rem;margin-bottom:1rem}
.report{margin:0;text-align:left;color:inherit;font:inherit;font-weight:600;cursor:pointer;padding:1rem}
.report[aria-pressed="true"]{outline:2px solid #285b3f;background:#edf4ee}
.report-panel .select-field{display:block;max-width:24rem;margin:.35rem 0 1rem}
.preferences{display:flex;align-items:center;gap:.55rem;min-height:2.5rem}
.preferences input{width:1.25rem;height:1.25rem;flex:none}
iframe{width:100%;height:70vh;border:1px solid #cadbd0;margin-top:1rem}
</style>
