<script setup>
import { reactive, watch } from 'vue';
const props = defineProps({ trip: { type: Object, default: null }, saving: Boolean, mode: { type: String, default: 'create' } });
const emit = defineEmits(['submit', 'cancel', 'dirty']);
const form = reactive({ destination: '', travelDate: '', seatCapacity: '', defaultPassengerAmount: '', fundraisingGoal: '', busType: 'single' });
const errors = reactive({});
watch(() => props.trip, (trip) => {
  for (const key of Object.keys(form)) form[key] = trip?.[key] == null ? (key === 'busType' ? 'single' : '') : String(trip[key]);
  if (form.busType === 'unknown') form.busType = 'single';
  Object.keys(errors).forEach((key) => delete errors[key]);
}, { immediate: true });
function markDirty() { emit('dirty'); }
function submit() {
  Object.keys(errors).forEach((key) => delete errors[key]);
  const data = {
    destination: form.destination.trim() || null,
    travelDate: form.travelDate || null,
    seatCapacity: form.seatCapacity === '' ? null : Number(form.seatCapacity),
    busType: form.busType,
    lowerDeckSeats: form.busType === 'double' && form.seatCapacity !== '' ? Math.ceil(Number(form.seatCapacity) / 2) : null,
    upperDeckSeats: form.busType === 'double' && form.seatCapacity !== '' ? Math.floor(Number(form.seatCapacity) / 2) : null,
    defaultPassengerAmount: form.defaultPassengerAmount === '' ? null : form.defaultPassengerAmount.replace(',', '.'),
    fundraisingGoal: form.fundraisingGoal === '' ? null : form.fundraisingGoal.replace(',', '.'),
  };
  if (data.seatCapacity !== null && (!Number.isSafeInteger(data.seatCapacity) || data.seatCapacity < 40 || data.seatCapacity > 68)) errors.seatCapacity = 'Informe entre 40 e 68 poltronas.';
  if (data.fundraisingGoal !== null && !/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/.test(data.fundraisingGoal)) errors.fundraisingGoal = 'Informe um valor com até duas casas decimais.';
  if (data.defaultPassengerAmount !== null && (!/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/.test(data.defaultPassengerAmount) || Number(data.defaultPassengerAmount) === 0)) errors.defaultPassengerAmount = 'Informe um valor maior que zero.';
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
    <fieldset class="bus-choice"><legend>Tipo de ônibus</legend><div class="bus-options"><label v-for="option in [{ value: 'single', title: '1 andar' }, { value: 'double', title: '2 andares' }]" :key="option.value" class="bus-card" :class="{ chosen: form.busType === option.value }"><input v-model="form.busType" type="radio" name="busType" :value="option.value" /><span class="bus-picture" :class="option.value" aria-hidden="true"><span class="bus-windows"></span><span v-if="option.value === 'double'" class="bus-windows"></span><span class="bus-wheels"></span></span><strong>{{ option.title }}</strong></label></div></fieldset>
    <label for="defaultPassengerAmount">Valor padrão por passageiro (R$)</label>
    <input id="defaultPassengerAmount" v-model="form.defaultPassengerAmount" type="text" inputmode="decimal" placeholder="Opcional" :aria-invalid="!!errors.defaultPassengerAmount" :aria-describedby="errors.defaultPassengerAmount ? 'default-amount-error' : undefined" />
    <p v-if="errors.defaultPassengerAmount" id="default-amount-error" class="field-error" role="alert">{{ errors.defaultPassengerAmount }}</p>
    <label for="fundraisingGoal">Meta de arrecadação (R$)</label>
    <div class="money-input"><span aria-hidden="true">R$</span><input id="fundraisingGoal" v-model="form.fundraisingGoal" type="text" inputmode="decimal" placeholder="0,00" :aria-invalid="!!errors.fundraisingGoal" :aria-describedby="errors.fundraisingGoal ? 'goal-error' : undefined" /></div>
    <p v-if="errors.fundraisingGoal" id="goal-error" class="field-error">{{ errors.fundraisingGoal }}</p>
    <div class="actions"><button class="button primary" type="submit" :disabled="saving">{{ saving ? 'Salvando...' : mode === 'create' ? 'Criar minha viagem' : 'Salvar alterações' }}</button><button v-if="mode === 'edit'" class="button subtle" type="button" :disabled="saving" @click="emit('cancel')">Cancelar</button></div>
  </form>
</template>
<style scoped>
.bus-choice{border:0;padding:0;margin:1.5rem 0}.bus-choice legend{font-weight:700;font-size:1.1rem;margin-bottom:.75rem}.bus-options{display:grid;grid-template-columns:repeat(auto-fit,minmax(165px,1fr));gap:.75rem}.bus-card{display:flex;align-items:center;flex-direction:column;gap:.5rem;min-height:130px;padding:1rem;border:3px solid #abc8b2;border-radius:1rem;background:#f2f8f2;cursor:pointer;text-align:center}.bus-card.chosen{border-color:#237247;background:#dff2e5}.bus-card input{align-self:flex-start;width:1.4rem;height:1.4rem;accent-color:#237247}.bus-icon{font-size:2.8rem;line-height:1;color:#237247}.deck-counts label{display:block;font-weight:700;margin-top:1rem}.deck-counts input{width:100%;min-height:3rem}
.bus-picture{position:relative;display:flex;flex-direction:column;justify-content:center;gap:.3rem;width:6rem;height:2.8rem;padding:.4rem .6rem;border:3px solid #237247;border-radius:.7rem .9rem .3rem .3rem;background:#cde8d5}.bus-picture.double{height:3.6rem}.bus-windows{height:.65rem;width:100%;background:repeating-linear-gradient(90deg,#81b9ad 0 14px,#237247 14px 17px);border-radius:.2rem}.bus-wheels{position:absolute;bottom:-.45rem;left:.7rem;width:.8rem;height:.8rem;border-radius:50%;background:#214c37;box-shadow:3.5rem 0 #214c37}.bus-unknown{display:grid;place-items:center;width:3rem;height:3rem;border:3px solid #237247;border-radius:50%;font-size:2rem;font-weight:700;color:#237247}
</style>
