<script setup>
import { nextTick, onMounted, onBeforeUnmount, ref } from 'vue'; import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'; import TripForm from '../components/TripForm.vue'; import { tripsApi } from '../services/tripsApi.js';
import { formatMoney } from '../utils/format.js';
const route = useRoute(), router = useRouter(); const trip = ref(null), error = ref(''), saving = ref(false), dirty = ref(false);
const review = ref(null), reviewHeading = ref(null);
const markDirty = () => { dirty.value = true; review.value = null; };
async function load() { error.value = ''; try { trip.value = await tripsApi.get(route.params.id); } catch (e) { error.value = e.message; } }
function leave(event) { if (dirty.value) { event.preventDefault(); event.returnValue = ''; } }
onMounted(() => { load(); window.addEventListener('beforeunload', leave); }); onBeforeUnmount(() => window.removeEventListener('beforeunload', leave));
onBeforeRouteLeave(() => !dirty.value || window.confirm('Há alterações não salvas. Deseja sair sem salvar?'));
function cancel() { router.push(`/viagens/${route.params.id}`); }
async function save(data) {
  if (saving.value) return;
  saving.value = true;
  error.value = '';
  try {
    await tripsApi.update(route.params.id, data);
    dirty.value = false;
    router.push(`/viagens/${route.params.id}?atualizada=1`);
  } catch (cause) {
    if (cause.code === 'DEFAULTS_REVIEW_REQUIRED') {
      const { defaultsConfirmation, ...changes } = data;
      review.value = { changes, ...cause.details };
      nextTick(() => reviewHeading.value?.focus());
    } else error.value = cause.message;
  } finally { saving.value = false; }
}
function applyReviewed(confirm) {
  const { changes, token } = review.value;
  return save({ ...changes, ...(confirm ? { defaultsConfirmation: token } : { defaultsMode: 'safe' }) });
}
</script>
<template>
  <main class="container">
    <RouterLink class="back-link" :to="`/viagens/${route.params.id}`">← Voltar para viagem</RouterLink>
    <header class="page-heading"><h1>Editar viagem</h1><p>Complete ou altere as informações quando quiser.</p></header>
    <p v-if="trip === null && !error" role="status">Carregando viagem...</p>
    <p v-if="error" class="notice error" role="alert">{{ error }}</p>
    <section v-if="review" class="card form review" aria-labelledby="review-heading">
      <h2 id="review-heading" ref="reviewHeading" tabindex="-1">Conferir alterações de valores</h2>
      <p>Confira as meias tarifas e os históricos de pagamento antes de confirmar.</p>
      <ul>
        <li v-for="person in review.review" :key="person.id">
          <strong>{{ person.name }} · Poltrona {{ person.seatNumber }}</strong>
          <ul>
            <li v-for="effect in person.effects" :key="effect.category">
              {{ effect.category === 'bus' ? 'Ônibus' : 'Hotel' }}{{ effect.half ? ' (meia tarifa)' : '' }}
              <template v-if="effect.blocked"> · Valor mantido. Defina uma nova referência individualmente.</template>
              <template v-else> · De {{ formatMoney(effect.before) }} para {{ formatMoney(effect.after) }}</template>
              · Recebido {{ formatMoney(effect.paid) }}<template v-if="Number(effect.excess) > 0"> · Excedente {{ formatMoney(effect.excess) }}</template>
            </li>
          </ul>
        </li>
      </ul>
      <div class="actions">
        <button type="button" class="button primary" :disabled="saving" @click="applyReviewed(true)">Confirmar atualizações</button>
        <button type="button" class="button subtle" :disabled="saving" @click="applyReviewed(false)">Manter valores dos passageiros em revisão</button>
        <button type="button" class="button subtle" :disabled="saving" @click="review = null">Voltar à edição</button>
      </div>
    </section>
    <p v-if="trip?.closedAt" class="notice">Viagem encerrada. Reabra a viagem para editar seus dados.</p>
    <TripForm v-else-if="trip" mode="edit" :trip="trip" :saving="saving" @dirty="markDirty" @cancel="cancel" @submit="save" />
  </main>
</template>

<style scoped>
.review{margin-bottom:1rem}.review ul{padding-left:1.3rem}.review li{margin:.35rem 0}
</style>
