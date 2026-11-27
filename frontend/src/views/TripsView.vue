<script setup>
import { onMounted, ref } from 'vue'; import { useRoute } from 'vue-router'; import { tripsApi } from '../services/tripsApi.js'; import TripCard from '../components/TripCard.vue';
const route = useRoute(); const trips = ref(null); const error = ref('');
async function load() { error.value = ''; try { trips.value = await tripsApi.list(); } catch (e) { error.value = e.message; } }
onMounted(load);
</script>
<template><main class="container"><RouterLink class="back-link" to="/">← Voltar ao início</RouterLink><header class="page-heading"><h1>Minhas viagens</h1><p>Veja e organize suas viagens cadastradas.</p></header><p v-if="route.query.excluida" class="notice success" role="status">Viagem excluída com sucesso.</p><p v-if="trips === null && !error" role="status">Carregando suas viagens...</p><p v-if="error" class="notice error" role="alert">{{ error }} <button class="button subtle" @click="load">Tentar novamente</button></p><div v-if="trips?.length" class="trip-grid"><TripCard v-for="trip in trips" :key="trip.id" :trip="trip" /></div><div v-else-if="trips" class="card empty"><p>Nenhuma viagem cadastrada no momento.</p><RouterLink class="button primary" to="/">Criar minha viagem</RouterLink></div></main></template>
