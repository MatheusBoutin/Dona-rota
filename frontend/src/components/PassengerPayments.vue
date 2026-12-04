<script setup>
import { computed, reactive, ref, useId, watch } from 'vue';
import { financeApi } from '../services/financeApi.js';

const props = defineProps({
  readOnly: Boolean,
  tripId: { type: [String, Number], required: true }, passengerId: { type: Number, required: true },
  category: { type: String, required: true }, detail: { type: Object, required: true },
  legacyPaid: { type: String, default: '0.00' },
});
const emit = defineEmits(['updated', 'receipt']);
const uid = useId();
const hotel = computed(() => props.category === 'hotel');
const title = computed(() => hotel.value ? 'Hotel' : 'Ônibus');
const finance = ref(null), busy = ref(false), error = ref(''), message = ref(''), registering = ref(false);
const terms = reactive({ agreedAmount: '', complimentary: false, rate: 'full', courtesyNote: '' });
function applyFinance(detail) {
  finance.value = detail;
  terms.agreedAmount = (hotel.value ? detail.referenceAmount : detail.complimentary ? null : detail.agreedAmount) || '';
  terms.complimentary = detail.complimentary;
  terms.rate = detail.rate || 'full';
  terms.courtesyNote = detail.courtesyNote || '';
}
watch(() => props.detail, detail => {
  if (!finance.value) applyFinance(detail);
  else finance.value = detail;
}, { immediate: true });
const payment = reactive({ amount: '', method: 'PIX', paidOn: '', notes: '', idempotencyKey: '' });
const today = () => { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; };
const cents = value => { const text = String(value ?? '').replace(',', '.'); if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(text)) return null; const [whole, fraction = ''] = text.split('.'); const result = Number(whole) * 100 + Number(fraction.padEnd(2, '0')); return Number.isSafeInteger(result) ? result : null; };
const moneyCents = value => `R$ ${Math.floor(value / 100)},${String(value % 100).padStart(2, '0')}`;
const money = value => moneyCents(cents(value) ?? 0);
const preview = computed(() => { const balance = cents(finance.value?.balance); const amount = cents(payment.amount); return balance == null || amount == null ? null : balance - amount; });
const exceedsBalance = computed(() => preview.value != null && preview.value < 0);
const courtesy = computed(() => hotel.value ? terms.rate === 'courtesy' : terms.complimentary);
const reference = computed(() => cents(terms.agreedAmount));
const nextAmount = computed(() => courtesy.value || (hotel.value && terms.rate === 'none') ? 0 :
  terms.rate === 'half' && reference.value != null ? Math.ceil(reference.value / 2) : reference.value);
async function saveTerms() {
  if (busy.value) return;
  error.value = ''; message.value = '';
  const current = finance.value;
  const hotelUnused = hotel.value && terms.rate === 'none';
  const amount = terms.agreedAmount.trim().replace(',', '.');
  if ((!courtesy.value || hotel.value) && !hotelUnused && amount && !reference.value) { error.value = 'Informe um valor maior que zero, com até duas casas decimais.'; return; }
  if (hotel.value && terms.rate === 'half' && !reference.value) { error.value = 'Informe a tarifa integral de referência.'; return; }
  const payload = { agreedAmount: hotelUnused || (!hotel.value && courtesy.value) ? null : amount || null, complimentary: courtesy.value };
  if (courtesy.value) payload.courtesyNote = terms.courtesyNote.trim() || null;
  if (hotel.value) payload.rate = terms.rate;
  const changed = nextAmount.value !== cents(current.agreedAmount) || courtesy.value !== current.complimentary || (hotel.value && terms.rate !== current.rate);
  const releasingRoom = hotelUnused && current.roomId != null;
  if (releasingRoom || (changed && (Number(current.totalPaid) > 0 || Number(props.legacyPaid) > 0))) {
    if (nextAmount.value == null && Number(current.totalPaid) > 0) { error.value = 'Informe um valor acordado ou selecione uma condição que zere a cobrança.'; return; }
    const excess = Math.max(0, cents(current.totalPaid) - (nextAmount.value ?? 0));
    const effects = [releasingRoom && 'A vaga no quarto será liberada.',
      (Number(current.totalPaid) > 0 || Number(props.legacyPaid) > 0) && 'Os pagamentos registrados serão preservados.',
      excess > 0 && ('O valor excedente será de ' + moneyCents(excess) + '.')].filter(Boolean).join(' ');
    if (!window.confirm(effects + ' Confirmar a alteração?')) return;
    payload.confirmation = { agreedAmount: current.agreedAmount, totalPaid: current.totalPaid, status: current.status, legacyPaid: props.legacyPaid };
    if (hotel.value) Object.assign(payload.confirmation, { roomId: current.roomId, rate: current.rate, referenceAmount: current.referenceAmount });
  }
  busy.value = true;
  try {
    applyFinance(await financeApi.setTerms(props.tripId, props.passengerId, payload, props.category));
    registering.value = false; message.value = 'Condições atualizadas.'; emit('updated');
  } catch (cause) { error.value = cause.message; }
  finally { busy.value = false; }
}
function openPayment() {
  payment.amount = ''; payment.method = 'PIX'; payment.paidOn = today(); payment.notes = '';
  payment.idempotencyKey = crypto.randomUUID(); registering.value = true; error.value = ''; message.value = '';
}
async function register() {
  if (busy.value || !registering.value) return;
  if (!cents(payment.amount) || exceedsBalance.value) { error.value = 'Informe um valor maior que zero e dentro do saldo devedor.'; return; }
  busy.value = true; error.value = ''; message.value = '';
  try {
    finance.value = await financeApi.register(props.tripId, props.passengerId, { ...payment, amount: payment.amount.replace(',', '.') }, props.category);
    registering.value = false; message.value = 'Pagamento registrado.'; emit('updated');
  } catch (cause) { error.value = cause.message; }
  finally { busy.value = false; }
}
async function cancel(record) {
  if (busy.value || !window.confirm(`Cancelar o pagamento de ${money(record.amount)}?`)) return;
  busy.value = true; error.value = ''; message.value = '';
  try { finance.value = await financeApi.cancel(props.tripId, props.passengerId, record.id, props.category); message.value = 'Pagamento cancelado.'; emit('updated'); }
  catch (cause) { error.value = cause.message; }
  finally { busy.value = false; }
}
</script>

<template>
  <section class="payments-panel card" :aria-label="title">
    <h2>{{ title }}</h2>
    <p v-if="error" class="notice error" role="alert">{{ error }}</p>
    <p v-if="message" class="notice success" role="status">{{ message }}</p>
    <template v-if="finance">
      <div class="financial-summary"><p><strong>Valor acordado</strong><span>{{ finance.agreedAmount == null ? 'Não definido' : money(finance.agreedAmount) }}</span></p><p><strong>Total pago</strong><span>{{ money(finance.totalPaid) }}</span></p><p><strong>Saldo devedor</strong><span>{{ finance.balance == null ? '—' : money(finance.balance) }}</span></p><p><strong>Situação</strong><span>{{ finance.status }}</span></p></div>
      <progress :value="finance.progress" max="100" :aria-label="`Pagamento ${finance.progress}% concluído`">{{ finance.progress }}%</progress>
      <p v-if="Number(finance.excess) > 0" class="notice" role="status">Valor recebido excedente: {{ money(finance.excess) }}</p>
      <form v-if="!readOnly" class="finance-form" @submit.prevent="saveTerms">
        <label v-if="hotel" :for="uid + '-rate'">Tarifa de hotel</label>
        <select v-if="hotel" :id="uid + '-rate'" v-model="terms.rate" :disabled="busy">
          <option value="full">Tarifa integral</option><option value="half">Meia tarifa (50%)</option>
          <option value="courtesy">Cortesia</option><option value="none">Não utilizará hotel</option>
        </select>
        <template v-if="!(hotel && terms.rate === 'none') && !(!hotel && courtesy)">
          <label :for="uid + '-agreed-amount'">{{ hotel && terms.rate !== 'full' ? 'Tarifa integral de referência (R$)' : 'Valor acordado (R$)' }}</label>
          <input :id="uid + '-agreed-amount'" data-field="agreed-amount" v-model="terms.agreedAmount" inputmode="decimal" :disabled="busy" placeholder="Não definido" />
        </template>
        <p v-if="hotel && terms.rate === 'half' && nextAmount != null">Valor com meia tarifa: {{ moneyCents(nextAmount) }}</p>
        <label v-if="!hotel" class="checkbox-line"><input v-model="terms.complimentary" type="checkbox" :disabled="busy" /> Cortesia</label>
        <template v-if="courtesy">
          <label :for="uid + '-courtesy-note'">Motivo da cortesia (opcional)</label>
          <input :id="uid + '-courtesy-note'" v-model="terms.courtesyNote" maxlength="500" placeholder="Ex.: Ganhou o sorteio anual" :disabled="busy" />
        </template>
        <button type="submit" class="button subtle" :disabled="busy">Salvar condições</button>
      </form>
      <h3>Histórico de pagamentos</h3>
      <p v-if="!finance.payments.length">Nenhum pagamento registrado.</p>
      <ul v-else class="payment-list">
        <li v-for="record in finance.payments" :key="record.id">
          <div><strong>{{ money(record.amount) }}</strong> · {{ record.method }} · {{ record.paidOn }}<span v-if="record.canceledAt"> · Cancelado</span><small v-if="record.notes">{{ record.notes }}</small></div>
          <div class="receipt-actions">
            <button type="button" class="button subtle" :disabled="busy" @click="emit('receipt', { paymentId: record.id })">Recibo</button>
            <button v-if="!readOnly && !record.canceledAt" type="button" class="button subtle" :disabled="busy" @click="cancel(record)">Cancelar pagamento</button>
          </div>
        </li>
      </ul>
      <button v-if="!readOnly && !registering && finance.balance != null && Number(finance.balance) > 0" type="button" class="button primary" :disabled="busy" @click="openPayment">Registrar pagamento</button>
      <form v-if="!readOnly && registering" class="finance-form" @submit.prevent="register"><h3>Registrar pagamento</h3><label :for="uid + '-payment-amount'">Valor recebido (R$)</label><input :id="uid + '-payment-amount'" data-field="payment-amount" v-model="payment.amount" inputmode="decimal" required :disabled="busy" /><label :for="uid + '-payment-method'">Forma de pagamento</label><select :id="uid + '-payment-method'" data-field="payment-method" v-model="payment.method" :disabled="busy"><option>PIX</option><option>Dinheiro</option><option>Cartão</option><option>Outro</option></select><label :for="uid + '-payment-date'">Data do pagamento</label><input :id="uid + '-payment-date'" data-field="payment-date" v-model="payment.paidOn" type="date" required :disabled="busy" /><label :for="uid + '-payment-notes'">Observações</label><textarea :id="uid + '-payment-notes'" data-field="payment-notes" v-model="payment.notes" maxlength="1000" :disabled="busy" /><p v-if="preview != null && !exceedsBalance">Saldo após pagamento: {{ moneyCents(preview) }}</p><p v-if="exceedsBalance" role="alert">Valor maior que o saldo devedor.</p><div class="actions"><button type="submit" class="button primary" :disabled="busy || exceedsBalance">{{ busy ? 'Salvando...' : 'Salvar pagamento' }}</button><button type="button" class="button subtle" :disabled="busy" @click="registering = false">Voltar</button></div></form>
    </template>
  </section>
</template>

<style scoped>
.receipt-actions{display:flex;flex-wrap:wrap;gap:.5rem}
.payments-panel{display:grid;align-content:start;gap:.8rem}.payments-panel h2,.payments-panel h3{margin:0}.financial-summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.5rem}.financial-summary p{display:flex;flex-direction:column;gap:.2rem;margin:0;padding:.65rem;border:1px solid #dce7dc;border-radius:.55rem}.financial-summary strong{font-size:.88rem}.payments-panel progress{width:100%;height:1rem;accent-color:#237247}.finance-form{display:grid;gap:.45rem;padding:.8rem;border:1px solid #dce7dc;border-radius:.6rem}.finance-form h3{margin:.2rem 0}.finance-form input,.finance-form select,.finance-form textarea{width:100%;min-height:2.8rem;padding:.5rem;border:2px solid #aab8a8;border-radius:.55rem;font:inherit}.finance-form textarea{min-height:4rem}.finance-form .checkbox-line{display:flex;align-items:center;gap:.5rem}.checkbox-line input{width:1.3rem;min-height:1.3rem}.finance-form .button{justify-self:start;min-height:2.8rem}.payment-list{padding:0;list-style:none}.payment-list li{display:flex;align-items:center;justify-content:space-between;gap:.6rem;flex-wrap:wrap;padding:.7rem 0;border-top:1px solid #dce7dc}.payment-list small{display:block;margin-top:.2rem}@media(max-width:550px){.financial-summary{grid-template-columns:1fr}}
</style>
