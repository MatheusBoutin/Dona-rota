<script setup>
import { onMounted, ref } from 'vue';
import { tripsApi } from '../services/tripsApi.js';
import TripForm from '../components/TripForm.vue';
import { useRouter } from 'vue-router';
const router = useRouter(); const trips = ref(null); const error = ref(''); const saving = ref(false);
async function load() { error.value = ''; try { trips.value = await tripsApi.list(); } catch (e) { error.value = e.message; } }
async function create(data) { if (saving.value) return; saving.value = true; error.value = ''; try { const trip = await tripsApi.create(data); router.push(`/viagens/${trip.id}`); } catch (e) { error.value = e.message; } finally { saving.value = false; } }
onMounted(load);
</script>
<template>
  <main class="container"><div v-if="trips === null && !error" role="status">Carregando suas viagens...</div><div v-if="error" class="notice error" role="alert">{{ error }} <button class="button subtle" @click="load">Tentar novamente</button></div>
    <template v-if="trips"><header class="page-heading"><h1>{{ trips.length ? 'Bem-vinda ao Dona Rota!' : 'Bem-vinda ao Dona Rota!' }}</h1><p>{{ trips.length ? 'O que vamos organizar hoje?' : 'Vamos organizar sua próxima viagem?' }}</p></header>
      <div v-if="trips.length" class="action-grid"><RouterLink class="card action-card" to="/nova-viagem"><span class="action-icon" aria-hidden="true">＋</span><h2>Criar nova viagem</h2><p>Vamos planejar outra viagem?</p></RouterLink><RouterLink class="card action-card" to="/viagens"><span class="action-icon" aria-hidden="true">▤</span><h2>Minhas viagens</h2><p>Veja e organize suas viagens cadastradas.</p></RouterLink></div>
      <TripForm v-else :saving="saving" @submit="create" />
    </template>
    <div class="actions"><RouterLink class="button subtle" to="/passageiros">Passageiros</RouterLink></div>
  </main>
</template>
