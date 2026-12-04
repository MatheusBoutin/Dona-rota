<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { formatMoney } from '../utils/format.js';
const props = defineProps({ trip: { type: Object, default: null }, saving: Boolean, mode: { type: String, default: 'create' } });
const emit = defineEmits(['submit', 'cancel', 'dirty']);
const form = reactive({ destination: '', travelDate: '', seatCapacity: '', defaultBusAmount: '', defaultHotelAmount: '', fundraisingGoal: '' });
const defaultsMode = ref('new');
const defaults = [
  { key: 'defaultBusAmount', label: 'Valor padrão do ônibus por passageiro (R$)' },
  { key: 'defaultHotelAmount', label: 'Valor padrão integral do hotel por passageiro (R$)' },
];
const decimal = /^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/;
const total = computed(() => {
  const values = defaults.map(({ key }) => form[key].trim().replace(',', '.')).filter(Boolean);
  if (!values.length || values.some(value => !decimal.test(value) || Number(value) === 0)) return 'A definir';
  const cents = values.reduce((sum, value) => {
    const [whole, fraction = ''] = value.split('.');
    return sum + Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  }, 0);
  return formatMoney(cents / 100);
});
const errors = reactive({});
watch(() => props.trip, (trip) => {
  for (const key of Object.keys(form)) form[key] = trip?.[key] == null ? '' : String(trip[key]);
  Object.keys(errors).forEach((key) => delete errors[key]);
}, { immediate: true });
function markDirty() { emit('dirty'); }
function submit() {
  Object.keys(errors).forEach((key) => delete errors[key]);
  const data = {
    destination: form.destination.trim() || null,
    travelDate: form.travelDate || null,
    seatCapacity: form.seatCapacity === '' ? null : Number(form.seatCapacity),
    fundraisingGoal: form.fundraisingGoal === '' ? null : form.fundraisingGoal.replace(',', '.'),
  };
  if (data.seatCapacity !== null && (!Number.isSafeInteger(data.seatCapacity) || data.seatCapacity < 40 || data.seatCapacity > 68)) errors.seatCapacity = 'Informe entre 40 e 68 poltronas.';
  if (data.fundraisingGoal !== null && !/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/.test(data.fundraisingGoal)) errors.fundraisingGoal = 'Informe um valor com até duas casas decimais.';
  for (const { key } of defaults) {
    const amount = form[key].trim().replace(',', '.') || null;
    if (amount !== null && (!decimal.test(amount) || Number(amount) === 0)) errors[key] = 'Informe um valor maior que zero com até duas casas decimais.';
    data[key] = amount;
  }
  if (props.mode === 'edit') data.defaultsMode = defaultsMode.value;
  if (Object.keys(errors).length) return;
  emit('submit', data);
}
</script>

<template>
  <form class="card form" novalidate @submit.prevent="submit" @input="markDirty">
    <h2>{{ mode === 'create' ? 'Crie sua primeira viagem' : 'Informações da viagem' }}</h2>
    <p v-if="mode === 'create'">Não precisa preencher tudo agora. Você poderá completar as informações depois.</p>
    <label for="destination">Para onde vamos?</label>
    <input id="destination" v-model="form.destination" type="text" maxlength="255" placeholder="Exemplo: Aparecida do Norte" :aria-invalid="!!errors.destination" :aria-describedby="errors.destination ? 'destination-error' : undefined" />
    <p v-if="errors.destination" id="destination-error" class="field-error">{{ errors.destination }}</p>
    <label for="travelDate">Qual será a data da viagem?</label>
    <input id="travelDate" v-model="form.travelDate" type="date" lang="pt-BR" :aria-invalid="!!errors.travelDate" />
    <p v-if="errors.travelDate" class="field-error">{{ errors.travelDate }}</p>
    <label for="seatCapacity">Quantidade de poltronas</label>
    <input id="seatCapacity" v-model="form.seatCapacity" type="number" min="40" max="68" step="1" inputmode="numeric" :aria-invalid="!!errors.seatCapacity" :aria-describedby="errors.seatCapacity ? 'seat-error' : undefined" />
    <p v-if="errors.seatCapacity" id="seat-error" class="field-error">{{ errors.seatCapacity }}</p>
    <template v-for="{ key, label } in defaults" :key="key">
      <label :for="key">{{ label }}</label>
      <input :id="key" v-model="form[key]" type="text" inputmode="decimal" placeholder="Opcional"
        :aria-invalid="!!errors[key]" :aria-describedby="errors[key] ? key + '-error' : undefined" />
      <p v-if="errors[key]" :id="key + '-error'" class="field-error" role="alert">{{ errors[key] }}</p>
    </template>
    <label for="default-total">Valor total por passageiro</label>
    <output id="default-total" for="defaultBusAmount defaultHotelAmount">{{ total }}</output>
    <template v-if="mode === 'edit'">
      <label for="default-application">Aplicar valores padrão</label>
      <select id="default-application" v-model="defaultsMode" class="select-field" :disabled="saving">
        <option value="new">Somente aos novos passageiros</option>
        <option value="existing">Também aos passageiros existentes que usam o padrão</option>
      </select>
    </template>
    <label for="fundraisingGoal">Meta de arrecadação (R$)</label>
    <div class="money-input"><span aria-hidden="true">R$</span><input id="fundraisingGoal" v-model="form.fundraisingGoal" type="text" inputmode="decimal" placeholder="0,00" :aria-invalid="!!errors.fundraisingGoal" :aria-describedby="errors.fundraisingGoal ? 'goal-error' : undefined" /></div>
    <p v-if="errors.fundraisingGoal" id="goal-error" class="field-error">{{ errors.fundraisingGoal }}</p>
    <div class="actions"><button class="button primary" type="submit" :disabled="saving">{{ saving ? 'Salvando...' : mode === 'create' ? 'Criar minha viagem' : 'Salvar alterações' }}</button><button v-if="mode === 'edit'" class="button subtle" type="button" :disabled="saving" @click="emit('cancel')">Cancelar</button></div>
  </form>
</template>
