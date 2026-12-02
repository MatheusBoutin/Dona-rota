<script setup>
import { nextTick, onMounted, ref } from 'vue';
import { peopleApi as api } from '../services/peopleApi.js';
import { formatDate } from '../utils/format.js';

const fields = [
  ['name', 'Nome completo', 255], ['phone', 'Telefone', 30, 'tel'],
  ['emergencyName', 'Contato de emergência', 255], ['emergencyPhone', 'Telefone de emergência', 30, 'tel'],
  ['cpf', 'CPF', 14], ['rg', 'RG', 30], ['birthDate', 'Data de nascimento', null, 'date'],
];
const query = ref(''), people = ref([]), selected = ref(null), form = ref({});
const busy = ref(false), error = ref(''), message = ref(''), detailHeading = ref(null);

async function run(action) {
  if (busy.value) return;
  busy.value = true; error.value = ''; message.value = '';
  try { await action(); }
  catch (cause) { error.value = cause.message; }
  finally { busy.value = false; }
}
const search = () => run(async () => { people.value = await api.list(query.value.trim()); });
onMounted(search);
function show(person) {
  selected.value = person;
  form.value = Object.fromEntries(fields.map(([key]) => [key, person[key] ?? '']));
  nextTick(() => detailHeading.value?.focus());
}
const open = id => run(async () => show(await api.get(id)));
const save = () => run(async () => {
  const updated = await api.update(selected.value.id, form.value);
  show(updated);
  people.value = people.value.map(person => person.id === updated.id ? { ...person, name: updated.name, phone: updated.phone } : person);
  message.value = 'Cadastro atualizado.';
});
</script>

<template>
  <main class="container">
    <RouterLink class="back-link" to="/">← Voltar ao início</RouterLink>
    <header class="page-heading"><h1>Passageiros</h1></header>
    <p v-if="error" class="notice error" role="alert">{{ error }}</p>
    <p v-if="message" class="notice success" role="status">{{ message }}</p>
    <div class="registry">
      <section class="card lookup" aria-label="Pesquisar passageiros">
        <form class="form" @submit.prevent="search">
          <label for="people-search">Nome ou telefone</label>
          <input id="people-search" v-model="query" type="search" maxlength="255" />
          <button type="submit" class="button primary" :disabled="busy">Pesquisar</button>
        </form>
        <p v-if="busy" role="status">Carregando…</p>
        <p v-else-if="!people.length">Nenhum cadastro encontrado.</p>
        <ul v-else>
          <li v-for="person in people" :key="person.id">
            <button type="button" class="button subtle" :aria-pressed="selected?.id === person.id" :disabled="busy" @click="open(person.id)">
              {{ person.name }}<span v-if="person.phone"> · {{ person.phone }}</span>
            </button>
          </li>
        </ul>
      </section>
      <section v-if="selected" class="card details-panel" aria-labelledby="registry-name">
        <h2 id="registry-name" ref="detailHeading" tabindex="-1">{{ selected.name }}</h2>
        <form class="form" @submit.prevent="save">
          <label v-for="[key, label, max, type] in fields" :key="key">
            {{ label }}
            <input v-model="form[key]" :type="type || 'text'" :maxlength="max" :required="key === 'name'" :disabled="busy" />
          </label>
          <div class="actions"><button type="submit" class="button primary" :disabled="busy">Salvar dados pessoais</button></div>
        </form>
        <h3>Histórico de viagens</h3>
        <p v-if="!selected.history.length">Nenhuma viagem vinculada.</p>
        <ul v-else>
          <li v-for="(trip, index) in selected.history" :key="index">
            <RouterLink v-if="!trip.tripRemoved" :to="'/viagens/' + trip.tripId">{{ trip.destination || 'Viagem em planejamento' }}</RouterLink>
            <span v-else>{{ trip.destination || 'Viagem em planejamento' }} (excluída)</span>
            · {{ formatDate(trip.travelDate) }} · Poltrona {{ trip.seatNumber }}
            <span v-if="trip.removed"> · Vínculo removido</span>
          </li>
        </ul>
      </section>
    </div>
  </main>
</template>

<style scoped>
.registry{display:grid;grid-template-columns:minmax(230px,330px) minmax(0,1fr);gap:1rem;align-items:start}
.lookup,.details-panel{padding:1.1rem;min-width:0}.lookup .button{margin-top:.45rem}
.lookup ul{list-style:none;padding:0;margin:.75rem 0 0}.lookup li .button{display:block;text-align:left;width:100%;overflow-wrap:anywhere}
.details-panel h2{margin:0;overflow-wrap:anywhere}.details-panel input{display:block}
@media(max-width:760px){.registry{grid-template-columns:1fr}}
</style>
