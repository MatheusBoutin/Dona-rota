<script setup>
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import PassengerPayments from '../components/PassengerPayments.vue';
import { financeApi } from '../services/financeApi.js';
import { formatDate, formatMoney } from '../utils/format.js';

const route = useRoute();
const tripId = computed(() => route.params.id);
const passengerId = computed(() => route.params.passengerId);
const base = computed(() => '/viagens/' + tripId.value + '/pagamentos');
const listing = ref(null), passenger = ref(null), loading = ref(false), error = ref('');
const search = ref(''), filter = ref('');
const receipt = ref(null), issuing = ref(false), receiptError = ref(''), receivedBy = ref('');
const reviewingLegacy = ref(false);
const statuses = ['Pendente', 'Parcial', 'Quitado', 'Cortesia', 'Sem valor definido'];
const normalize = text => text.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');
const filtered = computed(() => {
  const query = normalize(search.value.trim());
  return (listing.value?.passengers ?? []).filter(({ name, seatNumber, summary }) => {
    const matches = !query || normalize(name).includes(query) || (/^\d+$/.test(query) && seatNumber === Number(query));
    return matches && (!filter.value || (filter.value === 'review' ? summary.needsReview :
      filter.value === 'excess' ? Number(summary.excess) > 0 : summary.status === filter.value));
  });
});
const receiptUrl = computed(() => receipt.value && financeApi.receiptUrl(tripId.value, passengerId.value, receipt.value.id));
const categories = [{ key: 'bus', label: 'Ônibus' }, { key: 'hotel', label: 'Hotel' }, { key: 'complete', label: 'Completo' }];
const amount = value => value == null ? 'A definir' : formatMoney(value);
const seatLabel = number => number == null ? '—' : String(number).padStart(2, '0');
let loadVersion = 0;

async function load({ reset = false } = {}) {
  const version = ++loadVersion;
  const id = tripId.value, person = passengerId.value;
  error.value = '';
  if (reset) {
    listing.value = null;
    passenger.value = null;
    receipt.value = null;
    receiptError.value = '';
    receivedBy.value = '';
  }
  loading.value = true;
  try {
    const result = person ? await financeApi.overview(id, person) : await financeApi.list(id);
    if (version !== loadVersion) return;
    if (person) passenger.value = result;
    else listing.value = result;
  } catch (cause) {
    if (version === loadVersion) error.value = cause.message;
  } finally {
    if (version === loadVersion) loading.value = false;
  }
}
watch([tripId, passengerId], () => load({ reset: true }), { immediate: true });

async function issueReceipt(selection) {
  if (issuing.value) return;
  const id = tripId.value, person = passengerId.value;
  issuing.value = true;
  receiptError.value = '';
  receipt.value = null;
  try {
    const result = await financeApi.issueReceipt(id, person, { ...selection, receivedBy: receivedBy.value.trim() });
    if (id === tripId.value && person === passengerId.value) receipt.value = result;
  } catch (cause) {
    if (id === tripId.value && person === passengerId.value) receiptError.value = cause.message;
  } finally { issuing.value = false; }
}

function refresh() {
  receipt.value = null;
  return load();
}

async function reviewLegacyTerms() {
  if (reviewingLegacy.value || !window.confirm('Confirmar os valores atuais de ônibus e hotel? O valor anterior ficará no histórico.')) return;
  const { bus, hotel, legacy } = passenger.value;
  const id = tripId.value, person = passengerId.value;
  reviewingLegacy.value = true;
  try {
    await financeApi.reviewLegacyTerms(id, person, { busAmount: bus.agreedAmount, hotelAmount: hotel.agreedAmount,
      legacyAmount: legacy.agreedAmount, legacyCourtesy: legacy.complimentary, hotelRate: hotel.rate });
    if (id === tripId.value && person === passengerId.value) await refresh();
  } catch (cause) {
    if (id === tripId.value && person === passengerId.value) error.value = cause.message;
  } finally { reviewingLegacy.value = false; }
}
</script>

<template>
  <main class="container">
    <RouterLink class="back-link" :to="passengerId ? base : '/viagens/' + tripId">
      {{ passengerId ? '← Voltar para pagamentos' : '← Voltar para a viagem' }}
    </RouterLink>
    <header class="page-heading">
      <h1>{{ passenger?.name || 'Pagamentos' }}</h1>
      <p v-if="passenger">Poltrona {{ seatLabel(passenger.seatNumber) }}</p>
      <p v-else-if="listing?.trip.destination">{{ listing.trip.destination }}</p>
    <p v-if="passenger?.closedAt || listing?.trip.closedAt">Viagem encerrada · somente consulta</p>
    </header>
    <p v-if="loading && !passenger && !listing" role="status">Carregando pagamentos...</p>
    <p v-if="error" class="notice error" role="alert">{{ error }}</p>
    <section v-if="listing" class="card" aria-label="Pagamentos por passageiro">
      <div class="filters">
        <label>Nome ou poltrona <input v-model="search" type="search" /></label>
        <label>Situação financeira
          <select v-model="filter">
            <option value="">Todas</option>
            <option v-for="status in statuses" :key="status">{{ status }}</option>
            <option value="review">Pagamentos a regularizar</option>
            <option value="excess">Valores excedentes</option>
          </select>
        </label>
      </div>
      <p v-if="!filtered.length" role="status">{{ listing.passengers.length ? 'Nenhum passageiro encontrado.' : 'Nenhum passageiro cadastrado nesta viagem.' }}</p>
      <div v-else class="table-scroll" role="region" aria-label="Lista de pagamentos" tabindex="0">
        <table>
          <thead><tr><th scope="col">Nome completo</th><th scope="col">Poltrona</th><th scope="col">Valor total</th><th scope="col">Valor pago</th><th scope="col">Saldo pendente</th><th scope="col">Situação</th></tr></thead>
          <tbody>
            <tr v-for="row in filtered" :key="row.id">
              <th scope="row"><RouterLink :to="base + '/' + row.id">{{ row.name }}</RouterLink></th>
              <td>{{ seatLabel(row.seatNumber) }}</td><td>{{ amount(row.summary.agreedAmount) }}</td>
              <td>{{ amount(row.summary.totalPaid) }}</td><td>{{ amount(row.summary.balance) }}</td>
              <td>{{ row.summary.status }}<small v-if="row.summary.needsReview">Conferência financeira pendente</small><small v-if="Number(row.summary.excess) > 0">Valor excedente</small></td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
    <template v-if="passenger">
      <section class="card consolidated" aria-label="Resumo consolidado">
        <h2>Resumo consolidado</h2>
        <dl><div><dt>Valor total</dt><dd>{{ amount(passenger.summary.agreedAmount) }}</dd></div>
          <div><dt>Total recebido</dt><dd>{{ amount(passenger.summary.totalPaid) }}</dd></div>
          <div><dt>Saldo devedor</dt><dd>{{ amount(passenger.summary.balance) }}</dd></div></dl>
        <p v-if="Number(passenger.summary.excess) > 0">Valor recebido excedente: {{ amount(passenger.summary.excess) }}</p>
      </section>
      <div class="finance-grid">
        <PassengerPayments v-for="category in categories.slice(0, 2)" :key="passenger.id + category.key"
          :trip-id="tripId" :passenger-id="passenger.id" :category="category.key"
          :read-only="Boolean(passenger.closedAt)" :detail="passenger[category.key]" :legacy-paid="passenger.legacy.totalPaid"
          @updated="refresh" @receipt="issueReceipt" />
      </div>
      <details v-if="passenger.legacyTermsPending || passenger.legacy.payments.length" class="card legacy-review">
        <summary>{{ passenger.summary.needsReview ? 'Registros a regularizar' : 'Histórico de pagamentos antigos' }}</summary>
        <template v-if="passenger.legacyTermsPending">
          <p>Valor acordado no cadastro anterior: {{ passenger.legacy.complimentary ? 'Cortesia' : amount(passenger.legacy.agreedAmount) }}.</p>
          <button v-if="!passenger.closedAt && passenger.bus.agreedAmount != null && passenger.hotel.agreedAmount != null" type="button" class="button subtle" :disabled="reviewingLegacy" @click="reviewLegacyTerms">Confirmar os valores atuais</button>
          <p v-else-if="!passenger.closedAt">Confira e salve as condições de ônibus e hotel para concluir a revisão.</p>
        </template>
        <p v-if="passenger.legacy.payments.some(record => !record.canceledAt)">Confira os pagamentos antigos que ainda precisam de classificação.</p>
        <ul class="legacy-list">
          <li v-for="record in passenger.legacy.payments" :key="record.id">
            <span><strong>{{ amount(record.amount) }}</strong> · {{ record.method }} · {{ formatDate(record.paidOn) }}<small v-if="record.canceledAt">Cancelado</small><small v-if="record.notes">{{ record.notes }}</small></span>
            <button type="button" class="button subtle" :disabled="issuing" @click="issueReceipt({ paymentId: record.id })">Recibo</button>
          </li>
        </ul>
      </details>
      <section class="card receipts" aria-labelledby="receipts-title">
        <h2 id="receipts-title">Recibos consolidados</h2>
        <label v-if="!passenger.closedAt">Responsável pelo recebimento (opcional) <input v-model="receivedBy" maxlength="120" :disabled="issuing" /></label>
        <div class="actions">
          <button v-for="category in categories" :key="category.key" type="button" class="button subtle" :disabled="issuing"
            @click="issueReceipt({ scope: category.key })">{{ category.label }}</button>
        </div>
      </section>
      <div v-if="receiptError || receiptUrl || issuing" class="card receipt-result">
        <p v-if="receiptError" class="notice error" role="alert">{{ receiptError }}</p>
        <p v-else-if="issuing" role="status">{{ passenger.closedAt ? 'Buscando recibo…' : 'Emitindo recibo…' }}</p>
        <template v-else-if="receiptUrl">
          <p role="status">{{ receipt.invalidatedAt ? 'Recibo invalidado. Disponível para consulta.' : 'Recibo pronto.' }}</p>
          <div class="actions">
            <a class="button subtle" :href="receiptUrl" target="_blank" rel="noopener">Visualizar ou imprimir PDF</a>
            <a class="button subtle" :href="receiptUrl + '?download=1'" download>Baixar PDF</a>
          </div>
        </template>
      </div>
    </template>
  </main>
</template>

<style scoped>
.filters,.finance-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1rem}
.filters{margin-bottom:1rem}.finance-grid{margin:1rem 0;align-items:start}
.filters label,.receipts label{display:grid;gap:.35rem;font-weight:600}
.filters input,.filters select,.receipts input{width:100%;min-height:2.75rem;padding:.5rem;border:2px solid #aab8a8;border-radius:.55rem;font:inherit}
.receipts input{max-width:28rem}.receipts,.receipt-result{margin-top:1rem}
.table-scroll{overflow:auto}table{width:100%;border-collapse:collapse}
th,td{padding:.7rem;text-align:left;border-bottom:1px solid #dce7dc}
th a{display:inline-block;padding:.35rem 0;color:#194c36}td:nth-child(-n+5){white-space:nowrap}small{display:block}
.consolidated h2,.receipts h2{margin-top:0}.consolidated dl{display:flex;flex-wrap:wrap;gap:1rem 2rem;margin-bottom:0}
.consolidated dd{font-size:1.2rem;font-weight:700;margin:0}.legacy-list{padding:0;list-style:none}
.legacy-list li{display:flex;align-items:center;justify-content:space-between;gap:.75rem;padding:.6rem 0;border-top:1px solid #dce7dc}
.legacy-review{padding-block:.8rem}.legacy-review summary{cursor:pointer;color:#194c36;font-weight:600}
.receipt-result{position:sticky;bottom:.5rem;z-index:2;box-shadow:0 2px 12px #183d2a33}
@media(max-width:720px){.filters,.finance-grid{grid-template-columns:1fr}}
</style>
