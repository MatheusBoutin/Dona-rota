<script setup>
import { nextTick, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { expensesApi as api } from '../services/expensesApi.js';
import { formatDate, formatMoney } from '../utils/format.js';

const tripId = useRoute().params.id;
const state = ref(null), busy = ref(false), error = ref(''), message = ref('');
const panel = ref(null), heading = ref(null);
const form = ref({});
const categories = { bus: 'Ônibus', hotel: 'Hotel', food: 'Alimentação', other: 'Outros' };
const indicators = [
  ['received', 'Arrecadado dos passageiros'], ['contracted', 'Despesas contratadas'],
  ['paid', 'Despesas pagas'], ['pending', 'Despesas pendentes'],
  ['cash', 'Saldo atual em caixa'], ['projected', 'Saldo após quitar as despesas'],
];
const brl = cents => formatMoney(cents / 100);
const decimal = value => String(value).trim().replace(',', '.');
const today = () => {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(value => String(value).padStart(2, '0')).join('-');
};
let previousFocus;

async function run(action, success = '') {
  if (busy.value) return false;
  busy.value = true; error.value = ''; message.value = '';
  try {
    state.value = await action();
    message.value = success;
    return true;
  } catch (cause) {
    error.value = cause instanceof TypeError ? 'Não foi possível conectar. Tente novamente.' : cause.message;
    return false;
  } finally { busy.value = false; }
}
const load = () => run(() => api.get(tripId));
onMounted(load);

function open(type, expense = null) {
  previousFocus = document.activeElement;
  error.value = '';
  panel.value = { type, expense };
  if (type === 'expense') {
    form.value = {
      description: expense?.description ?? '', category: expense?.category ?? 'other',
      amount: expense ? (expense.contracted / 100).toFixed(2).replace('.', ',') : '',
      dueOn: expense?.dueOn ?? '', notes: expense?.notes ?? '',
      ...(!expense ? { idempotencyKey: crypto.randomUUID() } : {}),
    };
  } else if (type === 'payment') {
    form.value = { amount: '', paidOn: today(), idempotencyKey: crypto.randomUUID() };
  }
  nextTick(() => heading.value?.focus());
}
function close() {
  if (busy.value) return;
  panel.value = null;
  nextTick(() => previousFocus?.isConnected ? previousFocus.focus() : document.getElementById('expenses-title')?.focus());
}
async function save() {
  const expense = panel.value.expense;
  const payload = { ...form.value, amount: decimal(form.value.amount) };
  const paid = panel.value.type === 'payment';
  const operation = paid ? () => api.pay(tripId, expense.id, payload) : () => api.save(tripId, expense?.id ?? null, payload);
  if (await run(operation, paid ? 'Pagamento registrado.' : 'Despesa salva.')) close();
}
async function remove() {
  if (await run(() => api.remove(tripId, panel.value.expense.id), 'Despesa excluída.')) close();
}
</script>

<template>
  <main class="container">
    <RouterLink class="back-link" :to="'/viagens/' + tripId">← Voltar para a viagem</RouterLink>
    <header class="page-heading">
      <h1 id="expenses-title" tabindex="-1">Despesas</h1>
      <p v-if="state">{{ state.destination || 'Viagem em planejamento' }}</p>
    </header>
    <p v-if="busy && !state" role="status">Carregando despesas…</p>
    <p v-if="error" class="notice error" role="alert">{{ error }}</p>
    <p v-if="message" class="notice success" role="status">{{ message }}</p>
    <button v-if="error && !state" type="button" class="button subtle" @click="load">Tentar novamente</button>

    <template v-if="state">
      <dl class="indicators" aria-label="Resumo financeiro">
        <div v-for="[key, label] in indicators" :key="key">
          <dt>{{ label }}</dt><dd :class="{ negative: state.totals[key] < 0 }">{{ brl(state.totals[key]) }}</dd>
        </div>
      </dl>

      <section class="card categories" aria-labelledby="expense-category-title">
        <h2 id="expense-category-title">Totais por categoria</h2>
        <div class="table-scroll" tabindex="0" role="region" aria-label="Valores por categoria">
          <table>
            <thead><tr><th scope="col">Categoria</th><th scope="col">Contratado</th><th scope="col">Pago</th><th scope="col">Pendente</th></tr></thead>
            <tbody>
              <tr v-for="row in state.categories" :key="row.category">
                <th scope="row">{{ categories[row.category] }}</th>
                <td>{{ brl(row.contracted) }}</td><td>{{ brl(row.paid) }}</td><td>{{ brl(row.pending) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <div v-if="!state.closedAt" class="actions toolbar"><button type="button" class="button primary" :disabled="busy" @click="open('expense')">Adicionar despesa</button></div>

      <section v-if="panel" class="card form editor" aria-labelledby="expense-panel-title" @keydown.esc.prevent="close">
        <h2 id="expense-panel-title" ref="heading" tabindex="-1">
          {{ panel.type === 'delete' ? 'Excluir despesa?' : panel.type === 'payment' ? 'Registrar pagamento ao fornecedor' : panel.expense ? 'Editar despesa' : 'Adicionar despesa' }}
        </h2>
        <template v-if="panel.type === 'delete'">
          <p>{{ panel.expense.description }}</p>
          <p v-if="panel.expense.paid">Os pagamentos registrados continuam no histórico e no saldo em caixa.</p>
          <div class="actions">
            <button type="button" class="button danger" :disabled="busy" @click="remove">Confirmar exclusão</button>
            <button type="button" class="button subtle" :disabled="busy" @click="close">Cancelar</button>
          </div>
        </template>
        <form v-else @submit.prevent="save">
          <template v-if="panel.type === 'expense'">
            <label for="expense-description">Descrição</label>
            <input id="expense-description" v-model="form.description" required maxlength="255" :disabled="busy" />
            <label for="expense-category">Categoria</label>
            <select id="expense-category" v-model="form.category" class="select-field" :disabled="busy">
              <option v-for="(label, value) in categories" :key="value" :value="value">{{ label }}</option>
            </select>
          </template>
          <p v-else>Saldo devedor de {{ panel.expense.description }} {{ brl(panel.expense.pending) }}</p>
          <label for="expense-amount">{{ panel.type === 'payment' ? 'Valor pago (R$)' : 'Valor total (R$)' }}</label>
          <input id="expense-amount" v-model="form.amount" inputmode="decimal" pattern="[0-9]{1,10}([.,][0-9]{1,2})?" required :disabled="busy" />
          <template v-if="panel.type === 'expense'">
            <label for="expense-due">Vencimento (opcional)</label>
            <input id="expense-due" v-model="form.dueOn" type="date" :disabled="busy" />
            <label for="expense-notes">Observações (opcional)</label>
            <textarea id="expense-notes" v-model="form.notes" rows="3" maxlength="800" :disabled="busy" />
          </template>
          <template v-else>
            <label for="expense-paid-on">Data do pagamento</label>
            <input id="expense-paid-on" v-model="form.paidOn" type="date" required :disabled="busy" />
          </template>
          <div class="actions">
            <button type="submit" class="button primary" :disabled="busy">{{ panel.type === 'payment' ? 'Salvar pagamento' : 'Salvar despesa' }}</button>
            <button type="button" class="button subtle" :disabled="busy" @click="close">Cancelar</button>
          </div>
        </form>
      </section>

      <p v-if="!state.expenses.length" class="card">Nenhuma despesa cadastrada.</p>
      <article v-for="expense in state.expenses" :key="expense.id" class="card expense">
        <header>
          <h2>{{ expense.description }}</h2>
          <p>{{ categories[expense.category] }} · {{ expense.status }}<span v-if="expense.dueOn"> · Vencimento {{ formatDate(expense.dueOn) }}</span></p>
        </header>
        <dl class="amounts">
          <div><dt>{{ expense.archived ? 'Custo mantido' : 'Total' }}</dt><dd>{{ brl(expense.contracted) }}</dd></div>
          <div><dt>Pago</dt><dd>{{ brl(expense.paid) }}</dd></div>
          <div><dt>Pendente</dt><dd>{{ brl(expense.pending) }}</dd></div>
        </dl>
        <p v-if="expense.notes" class="notes">{{ expense.notes }}</p>
        <details>
          <summary>Histórico de pagamentos ({{ expense.history.length }})</summary>
          <p v-if="!expense.history.length">Nenhum pagamento registrado.</p>
          <ul v-else>
            <li v-for="payment in expense.history" :key="payment.id">{{ formatDate(payment.paidOn) }} · {{ brl(payment.amount) }}</li>
          </ul>
        </details>
        <div v-if="!expense.archived && !state.closedAt" class="actions">
          <button v-if="expense.pending" type="button" class="button primary" :disabled="busy" @click="open('payment', expense)">Registrar pagamento</button>
          <button type="button" class="button subtle" :disabled="busy" @click="open('expense', expense)">Editar</button>
          <button type="button" class="button danger-outline" :disabled="busy" @click="open('delete', expense)">Excluir</button>
        </div>
      </article>
    </template>
  </main>
</template>

<style scoped>
.indicators,.amounts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr));gap:.65rem;margin:0}
.indicators{margin-bottom:1rem}.indicators div{padding:.7rem .85rem;border:1px solid #d3e2d5;border-radius:.75rem;background:#edf4ee}
.indicators dd,.amounts dd{margin:0;color:#194c36;font-weight:700;overflow-wrap:anywhere}.indicators dd.negative{color:#912e2e}
.card{padding:1.15rem}.card h2{margin:0;font-size:1.25rem;overflow-wrap:anywhere}.expense{margin-top:.8rem}
.expense header p{margin:.25rem 0 .65rem}.expense details{margin-top:.75rem}.expense summary{cursor:pointer;font-weight:700}
.table-scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;margin-top:.55rem}th,td{padding:.45rem .65rem;text-align:left;border-bottom:1px solid #e1e8dd}
td{white-space:nowrap}.toolbar{margin:1rem 0}.editor{margin:0 0 1rem}.expense .actions{margin-top:1rem}
textarea{width:100%;resize:vertical;border:2px solid #aab8a8;border-radius:.65rem;padding:.55rem .8rem;color:#243629;font:inherit}
.notes{white-space:pre-wrap;overflow-wrap:anywhere}
</style>
