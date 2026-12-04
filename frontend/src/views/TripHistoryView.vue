<script setup>
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { tripsApi } from '../services/tripsApi.js';
import { formatDate, formatMoney } from '../utils/format.js';

const categories = {
  trip: 'Viagem', passengers: 'Passageiros', seats: 'Poltronas', payments: 'Pagamentos',
  rates: 'Tarifas', courtesies: 'Cortesias', lodging: 'Hospedagem', expenses: 'Despesas', receipts: 'Recibos',
};
const entities = {
  trip: 'Viagem', passenger: 'Passageiro', seat: 'Poltrona', move: 'Passageiro',
  layout: 'Mapa da viagem', payment: 'Pagamento', room: 'Quarto', expense: 'Despesa',
  expensePayment: 'Pagamento de despesa', receipt: 'Recibo', attachment: 'Anexo',
};
const descriptions = {
  trip: { created: 'Viagem criada', updated: 'Dados da viagem atualizados', removed: 'Viagem excluída', closed: 'Viagem encerrada', reopened: 'Viagem reaberta' },
  passengers: { created: 'Passageiro incluído', removed: 'Passageiro removido', restored: 'Passageiro incluído novamente', profileUpdated: 'Cadastro do passageiro atualizado' },
  seats: { moved: 'Passageiro mudou de poltrona', swapped: 'Passageiros trocaram de poltrona', undone: 'Mudança de poltrona desfeita', updated: 'Situação da poltrona alterada' },
  payments: { created: 'Pagamento registrado', canceled: 'Pagamento cancelado', updated: 'Pagamento atualizado', removed: 'Pagamento removido' },
  rates: { updated: 'Condições de pagamento atualizadas' },
  courtesies: { updated: 'Cortesia atualizada' },
  lodging: { created: 'Quarto adicionado', updated: 'Hospedagem atualizada', removed: 'Quarto removido' },
  expenses: { created: 'Despesa cadastrada', updated: 'Despesa atualizada', removed: 'Despesa excluída', restored: 'Despesa restaurada' },
  receipts: { created: 'Recibo emitido', invalidated: 'Recibo invalidado', removed: 'Recibo removido' },
};
function describe(event) {
  if (event.entity === 'layout') return 'Mapa de poltronas atualizado';
  if (event.entity === 'attachment') return event.operation === 'created' ? 'Anexo incluído' : 'Anexo removido';
  if (event.entity === 'expensePayment') {
    return { created: 'Pagamento de despesa registrado', updated: 'Pagamento de despesa atualizado', removed: 'Pagamento de despesa removido' }[event.operation];
  }
  if (event.entity === 'room' && event.operation === 'updated') return 'Quarto atualizado';
  return descriptions[event.category]?.[event.operation] ?? 'Registro atualizado';
}

const labels = {
  destination: 'Destino', travelDate: 'Data da viagem', seatCapacity: 'Capacidade do ônibus',
  fundraisingGoal: 'Meta de arrecadação', defaultPassengerAmount: 'Valor padrão anterior',
  defaultBusAmount: 'Valor padrão de ônibus', defaultHotelAmount: 'Valor padrão de hotel',
  closedAt: 'Encerramento', deletedAt: 'Remoção', seatNumber: 'Poltrona', seatCount: 'Quantidade de poltronas', status: 'Situação',
  seatPositions: 'Posições alteradas',
  passengerId: 'Passageiro', otherPassengerId: 'Outro passageiro', agreedAmount: 'Valor acordado',
  busAmount: 'Valor de ônibus', hotelAmount: 'Valor de hotel', hotelRate: 'Tarifa do hotel',
  busUsesDefault: 'Usa o valor padrão de ônibus', hotelUsesDefault: 'Usa o valor padrão de hotel',
  legacyTermsReviewed: 'Valores anteriores revisados', complimentary: 'Cortesia no cadastro anterior',
  busCourtesy: 'Cortesia de ônibus', hotelCourtesy: 'Cortesia de hotel', roomId: 'Quarto',
  lodgingOptOut: 'Dispensou hospedagem', amount: 'Valor', category: 'Categoria',
  method: 'Forma de pagamento', paidOn: 'Data do pagamento', canceledAt: 'Cancelamento',
  capacity: 'Vagas', dueOn: 'Vencimento', expenseId: 'Despesa', scope: 'Tipo de recibo',
  paymentIds: 'Pagamentos', invalidatedAt: 'Invalidação',
};
const moneyFields = new Set(['fundraisingGoal', 'defaultPassengerAmount', 'defaultBusAmount', 'defaultHotelAmount', 'agreedAmount', 'busAmount', 'hotelAmount', 'amount']);
const terms = {
  free: 'Livre', reserved: 'Reservada', blocked: 'Bloqueada', full: 'Integral', half: 'Meia tarifa',
  courtesy: 'Cortesia', none: 'Sem hospedagem', bus: 'Ônibus', hotel: 'Hotel', food: 'Alimentação',
  other: 'Outros', payment: 'Individual', complete: 'Completo',
};
const dayFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full' });
const hourFormat = new Intl.DateTimeFormat('pt-BR', { timeStyle: 'short' });
const momentFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
function valueLabel(key, value) {
  if (value == null) return '—';
  if (typeof value === 'boolean') return value ? 'Sim' : 'Não';
  if (moneyFields.has(key)) return formatMoney(value);
  if (key.endsWith('At')) return momentFormat.format(new Date(value));
  if (['travelDate', 'dueOn', 'paidOn'].includes(key)) return formatDate(value);
  if (key === 'seatPositions') return value.map(([seat, [x, y]]) => `${seat} (fileira ${y + 1}, coluna ${x + 1})`).join(', ');
  if (Array.isArray(value)) return value.join(', ');
  return ['status', 'hotelRate', 'category', 'scope'].includes(key) ? terms[value] ?? value : value;
}
function snapshots(event) {
  return [ ['Antes', event.before], ['Depois', event.after] ].filter(([, values]) => values && Object.keys(values).length);
}

const route = useRoute();
const category = ref(''), events = ref([]), cursor = ref(null), loading = ref(false), error = ref('');
let requestVersion = 0;
const grouped = computed(() => {
  const groups = new Map();
  for (const event of events.value) {
    const day = dayFormat.format(new Date(event.occurredAt));
    if (!groups.has(day)) groups.set(day, []);
    groups.get(day).push(event);
  }
  return groups;
});
async function load({ append = false } = {}) {
  const version = ++requestVersion;
  if (!append) {
    events.value = [];
    cursor.value = null;
  }
  error.value = '';
  loading.value = true;
  try {
    const page = await tripsApi.history(route.params.id, { category: category.value, before: cursor.value });
    if (version !== requestVersion) return;
    events.value = [...events.value, ...page.events];
    cursor.value = page.nextCursor;
  } catch (cause) {
    if (version === requestVersion) error.value = cause.message;
  } finally {
    if (version === requestVersion) loading.value = false;
  }
}
watch([() => route.params.id, category], () => load(), { immediate: true });
</script>

<template>
  <main class="container">
    <RouterLink class="back-link" :to="`/viagens/${route.params.id}`">← Voltar para a viagem</RouterLink>
    <header class="page-heading"><h1>Histórico da viagem</h1></header>
    <label class="filter">Categoria
      <select v-model="category" class="select-field">
        <option value="">Todas</option>
        <option v-for="(label, key) in categories" :key="key" :value="key">{{ label }}</option>
      </select>
    </label>
    <p v-if="error" class="notice error" role="alert">
      {{ error }}
      <button type="button" class="button subtle" @click="load({ append: Boolean(cursor) })">Tentar novamente</button>
    </p>
    <p v-if="loading" role="status">Carregando histórico…</p>
    <p v-else-if="!error && !events.length" class="card" role="status">Nenhuma alteração registrada nesta categoria.</p>
    <section v-for="[day, entries] in grouped" :key="day" class="history-day">
      <h2>{{ day }}</h2>
      <ol class="timeline">
        <li v-for="event in entries" :key="event.id" class="card entry">
          <time :datetime="event.occurredAt">{{ hourFormat.format(new Date(event.occurredAt)) }}</time>
          <div class="entry-content">
            <h3>{{ describe(event) }}</h3>
            <p>{{ categories[event.category] }} · {{ entities[event.entity] }} nº {{ event.entityId }}</p>
            <details v-if="snapshots(event).length">
              <summary>Ver valores</summary>
              <div class="snapshots">
                <section v-for="[caption, values] in snapshots(event)" :key="caption">
                  <h4>{{ caption }}</h4>
                  <dl>
                    <div v-for="(value, key) in values" :key="key">
                      <dt>{{ labels[key] }}</dt><dd>{{ valueLabel(key, value) }}</dd>
                    </div>
                  </dl>
                </section>
              </div>
            </details>
          </div>
        </li>
      </ol>
    </section>
    <button v-if="cursor && !error" type="button" class="button subtle" :disabled="loading" @click="load({ append: true })">
      Carregar registros anteriores
    </button>
  </main>
</template>

<style scoped>
.filter{display:grid;gap:.3rem;max-width:18rem;margin-bottom:1rem;font-weight:700}
.history-day{margin-bottom:1.5rem}.history-day h2{font-size:1.15rem}
.timeline{display:grid;gap:.6rem;padding:0;list-style:none}
.entry{display:flex;gap:.8rem;padding:.9rem;flex-wrap:wrap}
.entry time{font-variant-numeric:tabular-nums;color:#4b5e50}
.entry-content{flex:1;min-width:0;overflow-wrap:anywhere}
.entry h3,.entry p,.entry h4{margin:0}.entry h3{font-size:1rem}
.entry p{color:#4b5e50;font-size:.9rem}.entry summary{margin-top:.4rem;cursor:pointer}
.snapshots{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,13rem),1fr));gap:.65rem;margin-top:.5rem}
.snapshots section{padding:.55rem;background:#f7f8f3;border-radius:.6rem}
.snapshots dl{margin:0}.snapshots dt{font-weight:700}.snapshots dd{margin:0 0 .3rem}
</style>
