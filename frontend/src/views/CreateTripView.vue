<script setup>
import { ref } from 'vue'; import { useRouter } from 'vue-router'; import TripForm from '../components/TripForm.vue'; import { tripsApi } from '../services/tripsApi.js';
const router = useRouter(); const saving = ref(false); const error = ref('');
async function create(data) { if (saving.value) return; saving.value = true; error.value = ''; try { const trip = await tripsApi.create(data); router.push(`/viagens/${trip.id}`); } catch (e) { error.value = e.message; } finally { saving.value = false; } }
</script>
<template><main class="container"><RouterLink class="back-link" to="/">← Voltar ao início</RouterLink><header class="page-heading"><h1>Criar nova viagem</h1><p>Vamos planejar outra viagem?</p></header><p v-if="error" class="notice error" role="alert">{{ error }}</p><TripForm :saving="saving" @submit="create" /></main></template>
