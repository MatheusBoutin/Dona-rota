<script setup>
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { tripsApi } from '../services/tripsApi.js';
import { formatDate, formatMoney, tripName, creationDate } from '../utils/format.js';
import ConfirmDeleteDialog from '../components/ConfirmDeleteDialog.vue';

const route = useRoute(), router = useRouter();
const trip = ref(null), error = ref(''), showDelete = ref(false), deleting = ref(false);
const summary = ref(null), dialog = ref(null), checking = ref(false), saving = ref(false), notice = ref('');
const goalPercent = computed(() => {
  const goal = Number(trip.value?.fundraisingGoal);
  return goal > 0 ? Math.floor(Number(summary.value.totalCollected) / goal * 100) : null;
});
async function load(id = route.params.id) {
  error.value = '';
  try {
    const data = await tripsApi.summary(id);
    if (id !== route.params.id) return false;
    summary.value = data;
    trip.value = data.trip;
    return true;
  } catch (e) {
    if (id === route.params.id) error.value = e.message;
    return false;
  }
}
async function confirmClosure() {
  checking.value = true;
  const loaded = await load();
  checking.value = false;
  if (loaded) dialog.value?.showModal();
}
async function setClosure() {
  if (saving.value) return;
  const id = route.params.id, closed = !trip.value.closedAt;
  saving.value = true;
  try {
    const updated = await tripsApi.setClosure(id, closed);
    if (id !== route.params.id) return;
    trip.value = updated;
    dialog.value.close();
    await load(id);
    if (id === route.params.id) notice.value = closed ? 'Viagem encerrada.' : 'Viagem reaberta.';
  } catch (e) {
    if (id === route.params.id) {
      dialog.value?.close();
      error.value = e.message;
    }
  } finally { saving.value = false; }
}
async function remove() { if (deleting.value) return; deleting.value = true; error.value = ''; try { await tripsApi.remove(route.params.id); showDelete.value = false; router.push('/viagens?excluida=1'); } catch (e) { error.value = `${e.message} A viagem continua cadastrada.`; showDelete.value = false; } finally { deleting.value = false; } }
watch(() => route.params.id, id => {
  trip.value = null;
  showDelete.value = false;
  notice.value = '';
  load(id);
}, { immediate: true });
</script>
<template>
<main class="container"><RouterLink class="back-link" to="/viagens">← Voltar para minhas viagens</RouterLink><p v-if="route.query.atualizada" class="notice success" role="status">Viagem atualizada com sucesso!</p><p v-if="trip === null && !error" role="status">Carregando viagem...</p><p v-if="error" class="notice error" role="alert">{{ error }}</p><p v-if="notice" class="notice success" role="status">{{ notice }}</p><button v-if="error && !trip" class="button subtle" @click="load()">Tentar novamente</button><template v-if="trip"><header class="page-heading"><h1>{{ tripName(trip) }}</h1><p>Criada em {{ creationDate(trip) }}</p><p>{{ trip.closedAt ? 'Encerrada · somente consulta' : 'Em andamento' }}</p></header><section class="card details" aria-label="Informações da viagem"><dl><div><dt>Destino</dt><dd>{{ trip.destination || 'Destino ainda não definido' }}</dd></div><div><dt>Data da viagem</dt><dd>{{ formatDate(trip.travelDate) }}</dd></div><div><dt>Assentos</dt><dd>{{ trip.seatCapacity ?? 'Assentos ainda não definidos' }}</dd></div><div><dt>Meta de arrecadação</dt><dd>{{ formatMoney(trip.fundraisingGoal) }}</dd></div></dl>
  <section class="summary" aria-labelledby="summary-title">
    <h2 id="summary-title">Resumo da viagem</h2>
    <dl class="indicators">
      <div><dt>Poltronas ocupadas</dt><dd>{{ summary.occupiedSeats }}<template v-if="trip.seatCapacity"> de {{ trip.seatCapacity }}</template></dd></div>
      <div><dt>Total arrecadado</dt><dd>{{ formatMoney(summary.totalCollected) }}</dd></div>
      <div><dt>Saldo a receber</dt><dd>{{ formatMoney(summary.balance) }}</dd></div>
      <div><dt>Passageiros aguardando quarto</dt><dd>{{ summary.awaitingRoom }}</dd></div>
    </dl>
    <div v-if="goalPercent !== null" class="goal">
      <label for="fundraising-progress">Progresso da meta de arrecadação · {{ goalPercent }}%</label>
      <progress id="fundraising-progress" :value="Math.min(goalPercent, 100)" max="100"></progress>
    </div>
    <p v-else>Defina uma meta maior que zero para acompanhar o progresso.</p>
  </section>
  <RouterLink class="history-link" :to="`/viagens/${trip.id}/historico`">Histórico</RouterLink>
  <nav class="actions trip-actions" aria-label="Ações da viagem"><RouterLink class="button primary" :to="`/viagens/${trip.id}/assentos`">Ver assentos</RouterLink><RouterLink class="button subtle" :to="`/viagens/${trip.id}/relatorios`">Relatórios</RouterLink><RouterLink class="button primary" :to="`/viagens/${trip.id}/pagamentos`">Pagamentos</RouterLink><RouterLink class="button subtle" :to="`/viagens/${trip.id}/hospedagem`">Hospedagem</RouterLink><RouterLink class="button subtle" :to="`/viagens/${trip.id}/despesas`">Despesas</RouterLink><RouterLink v-if="!trip.closedAt" class="button subtle" :to="`/viagens/${trip.id}/editar`">Editar viagem</RouterLink></nav><div class="actions delete-area">
    <button class="button subtle" :disabled="checking || saving" @click="confirmClosure">{{ trip.closedAt ? 'Reabrir viagem' : 'Encerrar viagem' }}</button>
    <button v-if="!trip.closedAt" class="button danger-outline" @click="showDelete = true"><span aria-hidden="true">🗑</span> Excluir viagem</button></div></section>
  <dialog ref="dialog" class="card closure-dialog" aria-labelledby="closure-title" @cancel="saving && $event.preventDefault()">
    <h2 id="closure-title">{{ trip.closedAt ? 'Reabrir esta viagem?' : 'Encerrar esta viagem?' }}</h2>
    <template v-if="!trip.closedAt">
      <p>A viagem ficará disponível para consulta, relatórios e reimpressão de recibos emitidos.</p>
      <template v-if="summary.pendingPayments || Number(summary.pendingExpenses) > 0 || summary.awaitingRoom">
        <p>Você pode encerrar a viagem com estas pendências.</p>
        <ul>
          <li v-if="summary.pendingPayments">Passageiros com saldo, valor a definir ou pagamento em revisão · {{ summary.pendingPayments }}</li>
          <li v-if="Number(summary.pendingExpenses) > 0">Despesas a pagar · {{ formatMoney(summary.pendingExpenses) }}</li>
          <li v-if="summary.awaitingRoom">Passageiros aguardando quarto · {{ summary.awaitingRoom }}</li>
        </ul>
      </template>
    </template>
    <p v-else>Os dados da viagem voltarão a aceitar alterações.</p>
    <div class="actions">
      <button class="button subtle" autofocus :disabled="saving" @click="dialog.close()">Cancelar</button>
      <button class="button primary" :disabled="saving" @click="setClosure">{{ trip.closedAt ? 'Confirmar reabertura' : 'Confirmar encerramento' }}</button>
    </div>
  </dialog>
  </template><ConfirmDeleteDialog v-if="showDelete" :label="trip.destination || `Viagem em planejamento, criada em ${creationDate(trip)}`" :deleting="deleting" @cancel="showDelete = false" @confirm="remove" /></main>
</template>

<style scoped>
.summary{margin-block:1.25rem}.summary .indicators{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,10rem),1fr));gap:.75rem}
.goal{display:grid;gap:.35rem}.goal progress{width:100%;accent-color:#237247}
.history-link{display:inline-block;margin-top:.5rem}
.closure-dialog{max-width:min(34rem,calc(100% - 2rem));border:0}.closure-dialog::backdrop{background:#173c2b88}
.trip-actions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}.trip-actions .button{min-width:0;padding-inline:.55rem;overflow-wrap:anywhere}
@media(max-width:620px){.trip-actions{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:360px){.trip-actions{grid-template-columns:1fr}}
</style>
