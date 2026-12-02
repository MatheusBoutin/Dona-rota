<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { financeApi } from '../services/financeApi.js';

const props = defineProps({ tripId: { type: [String, Number], required: true }, passengerId: { type: Number, required: true }, initialCategory: { type: String, default: '' } });
const emit = defineEmits(['updated']);
const finance = ref(null), busy = ref(false), error = ref(''), message = ref(''), registering = ref(false);
const category = ref(props.initialCategory);
const categoryArgument = () => category.value ? [category.value] : [];
const terms = reactive({ agreedAmount: '', complimentary: false });
const payment = reactive({ amount: '', method: 'PIX', paidOn: '', notes: '', idempotencyKey: '' });
const today = () => { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; };
const cents = value => { const text = String(value ?? '').replace(',', '.'); if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(text)) return null; const [whole, fraction = ''] = text.split('.'); const result = Number(whole) * 100 + Number(fraction.padEnd(2, '0')); return Number.isSafeInteger(result) ? result : null; };
const moneyCents = value => `R$ ${Math.floor(value / 100)},${String(value % 100).padStart(2, '0')}`;
const money = value => moneyCents(cents(value) ?? 0);
const preview = computed(() => { const balance = cents(finance.value?.balance); const amount = cents(payment.amount); return balance == null || amount == null ? null : balance - amount; });
const exceedsBalance = computed(() => preview.value != null && preview.value < 0);
async function load() {
  busy.value = true; error.value = ''; message.value = '';
  finance.value = null;
  registering.value = false;
  try {
    finance.value = await financeApi.get(props.tripId, props.passengerId, ...categoryArgument());
    terms.agreedAmount = finance.value.agreedAmount || '';
    terms.complimentary = finance.value.complimentary;
  } catch (cause) { error.value = cause.message; }
  finally { busy.value = false; }
}
onMounted(load);
async function saveTerms() {
  if (busy.value) return;
  busy.value = true; error.value = ''; message.value = '';
  try {
    finance.value = await financeApi.setTerms(props.tripId, props.passengerId, { agreedAmount: terms.complimentary ? null : terms.agreedAmount.replace(',', '.') || null, complimentary: terms.complimentary }, ...categoryArgument());
    terms.agreedAmount = finance.value.agreedAmount || '';
    message.value = 'Valor atualizado.'; emit('updated');
  } catch (cause) { error.value = cause.message; }
  finally { busy.value = false; }
}
function openPayment() {
  payment.amount = ''; payment.method = 'PIX'; payment.paidOn = today(); payment.notes = '';
  payment.idempotencyKey = crypto.randomUUID(); registering.value = true; error.value = ''; message.value = '';
}
async function register() {
  if (busy.value || !registering.value) return;
  busy.value = true; error.value = ''; message.value = '';
  try {
    finance.value = await financeApi.register(props.tripId, props.passengerId, { ...payment, amount: payment.amount.replace(',', '.') }, ...categoryArgument());
    registering.value = false; message.value = 'Pagamento registrado.'; emit('updated');
  } catch (cause) { error.value = cause.message; }
  finally { busy.value = false; }
}
async function cancel(record) {
  if (busy.value || !window.confirm(`Cancelar o pagamento de ${money(record.amount)}?`)) return;
  busy.value = true; error.value = ''; message.value = '';
  try { finance.value = await financeApi.cancel(props.tripId, props.passengerId, record.id, ...categoryArgument()); message.value = 'Pagamento cancelado.'; emit('updated'); }
  catch (cause) { error.value = cause.message; }
  finally { busy.value = false; }
}
</script>

<template>
  <div class="payments-panel">
    <div>
      <label for="payment-category">Categoria</label>
      <select id="payment-category" v-model="category" :disabled="busy" @change="load">
        <option value="">Sem categoria</option><option value="bus">Ônibus</option><option value="hotel">Hotel</option>
      </select>
    </div>
    <p v-if="error" class="notice error" role="alert">{{ error }}</p>
    <p v-if="message" class="notice success" role="status">{{ message }}</p>
    <p v-if="!finance && busy" role="status">Carregando pagamentos...</p>
    <template v-if="finance">
      <div class="financial-summary"><p><strong>Valor acordado</strong><span>{{ finance.complimentary ? 'Cortesia' : finance.agreedAmount == null ? 'Não definido' : money(finance.agreedAmount) }}</span></p><p><strong>Total pago</strong><span>{{ money(finance.totalPaid) }}</span></p><p><strong>Saldo devedor</strong><span>{{ finance.balance == null ? '—' : money(finance.balance) }}</span></p><p><strong>Situação</strong><span>{{ finance.status }}</span></p></div>
      <progress :value="finance.progress" max="100" :aria-label="`Pagamento ${finance.progress}% concluído`">{{ finance.progress }}%</progress>
      <form class="finance-form" @submit.prevent="saveTerms"><h3>Valor da viagem</h3><label for="agreed-amount">Valor acordado (R$)</label><input id="agreed-amount" v-model="terms.agreedAmount" inputmode="decimal" :disabled="terms.complimentary || busy" placeholder="Não definido" /><label class="checkbox-line"><input v-model="terms.complimentary" type="checkbox" :disabled="busy" /> Cortesia</label><button type="submit" class="button subtle" :disabled="busy">Salvar valor</button></form>
      <h3>Histórico de pagamentos</h3><p v-if="!finance.payments.length">Nenhum pagamento registrado.</p><ul v-else class="payment-list"><li v-for="record in finance.payments" :key="record.id"><div><strong>{{ money(record.amount) }}</strong> · {{ record.method }} · {{ record.paidOn }}<span v-if="record.canceledAt"> · Cancelado</span><small v-if="record.notes">{{ record.notes }}</small></div><button v-if="!record.canceledAt" type="button" class="button subtle" :disabled="busy" @click="cancel(record)">Cancelar pagamento</button></li></ul>
      <button v-if="!registering && finance.balance != null && Number(finance.balance) > 0" type="button" class="button primary" :disabled="busy" @click="openPayment">Registrar pagamento</button>
      <form v-if="registering" class="finance-form" @submit.prevent="register"><h3>Registrar pagamento</h3><label for="payment-amount">Valor recebido (R$)</label><input id="payment-amount" v-model="payment.amount" inputmode="decimal" required :disabled="busy" /><label for="payment-method">Forma de pagamento</label><select id="payment-method" v-model="payment.method" :disabled="busy"><option>PIX</option><option>Dinheiro</option><option>Cartão</option><option>Outro</option></select><label for="payment-date">Data do pagamento</label><input id="payment-date" v-model="payment.paidOn" type="date" required :disabled="busy" /><label for="payment-notes">Observações</label><textarea id="payment-notes" v-model="payment.notes" maxlength="1000" :disabled="busy" /><p v-if="preview != null && !exceedsBalance">Saldo após pagamento: {{ moneyCents(preview) }}</p><p v-if="exceedsBalance" role="alert">Valor maior que o saldo devedor.</p><div class="actions"><button type="submit" class="button primary" :disabled="busy || exceedsBalance">{{ busy ? 'Salvando...' : 'Salvar pagamento' }}</button><button type="button" class="button subtle" :disabled="busy" @click="registering = false">Voltar</button></div></form>
    </template>
  </div>
</template>

<style scoped>
.payments-panel{display:grid;gap:.8rem}.financial-summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.5rem}.financial-summary p{display:flex;flex-direction:column;gap:.2rem;margin:0;padding:.65rem;border:1px solid #dce7dc;border-radius:.55rem}.financial-summary strong{font-size:.88rem}.payments-panel progress{width:100%;height:1rem;accent-color:#237247}.finance-form{display:grid;gap:.45rem;padding:.8rem;border:1px solid #dce7dc;border-radius:.6rem}.finance-form h3{margin:.2rem 0}.finance-form input,.finance-form select,.finance-form textarea{width:100%;min-height:2.8rem;padding:.5rem;border:2px solid #aab8a8;border-radius:.55rem;font:inherit}.finance-form textarea{min-height:4rem}.finance-form .checkbox-line{display:flex;align-items:center;gap:.5rem}.checkbox-line input{width:1.3rem;min-height:1.3rem}.finance-form .button{justify-self:start;min-height:2.8rem}.payment-list{padding:0;list-style:none}.payment-list li{display:flex;align-items:center;justify-content:space-between;gap:.6rem;flex-wrap:wrap;padding:.7rem 0;border-top:1px solid #dce7dc}.payment-list small{display:block;margin-top:.2rem}@media(max-width:550px){.financial-summary{grid-template-columns:1fr}}
</style>
