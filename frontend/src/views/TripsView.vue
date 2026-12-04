<script setup>
import { computed, onMounted, ref } from 'vue'; import { useRoute } from 'vue-router'; import { tripsApi } from '../services/tripsApi.js'; import TripCard from '../components/TripCard.vue';
const route = useRoute(); const trips = ref(null); const error = ref('');
const filter = ref('open');
const visibleTrips = computed(() => trips.value?.filter(trip =>
  filter.value === 'all' || Boolean(trip.closedAt) === (filter.value === 'closed')));
async function load() { error.value = ''; try { trips.value = await tripsApi.list(); } catch (e) { error.value = e.message; } }
onMounted(load);
</script>
<template><main class="container"><RouterLink class="back-link" to="/">← Voltar ao início</RouterLink><header class="page-heading"><h1>Minhas viagens</h1><p>Veja e organize suas viagens cadastradas.</p></header><label class="trip-filter">Situação da viagem<select v-model="filter"><option value="open">Em andamento</option><option value="closed">Encerradas</option><option value="all">Todas</option></select></label><p v-if="route.query.excluida" class="notice success" role="status">Viagem excluída com sucesso.</p><p v-if="trips === null && !error" role="status">Carregando suas viagens...</p><p v-if="error" class="notice error" role="alert">{{ error }} <button class="button subtle" @click="load">Tentar novamente</button></p><div v-if="visibleTrips?.length" class="trip-grid"><TripCard v-for="trip in visibleTrips" :key="trip.id" :trip="trip" /></div><div v-else-if="trips?.length" class="card empty"><p>Nenhuma viagem neste filtro.</p></div><div v-else-if="trips" class="card empty"><p>Nenhuma viagem cadastrada no momento.</p><RouterLink class="button primary" to="/">Criar minha viagem</RouterLink></div></main></template>

<style scoped>
.trip-filter{display:flex;flex-wrap:wrap;align-items:center;gap:.6rem;margin-bottom:1rem}.trip-filter select{min-height:2.75rem;padding:.4rem .65rem;font:inherit;border:1px solid #aab8a8;border-radius:.5rem;background:white;color:inherit}
</style>
