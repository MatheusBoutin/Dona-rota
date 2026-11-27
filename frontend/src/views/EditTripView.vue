<script setup>
import { onMounted, onBeforeUnmount, ref } from 'vue'; import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'; import TripForm from '../components/TripForm.vue'; import { tripsApi } from '../services/tripsApi.js';
const route = useRoute(), router = useRouter(); const trip = ref(null), error = ref(''), saving = ref(false), dirty = ref(false);
async function load() { error.value = ''; try { trip.value = await tripsApi.get(route.params.id); } catch (e) { error.value = e.message; } }
function leave(event) { if (dirty.value) { event.preventDefault(); event.returnValue = ''; } }
onMounted(() => { load(); window.addEventListener('beforeunload', leave); }); onBeforeUnmount(() => window.removeEventListener('beforeunload', leave));
onBeforeRouteLeave(() => !dirty.value || window.confirm('Há alterações não salvas. Deseja sair sem salvar?'));
function cancel() { router.push(`/viagens/${route.params.id}`); }
async function save(data) { if (saving.value) return; saving.value = true; error.value = ''; try { await tripsApi.update(route.params.id, data); dirty.value = false; router.push(`/viagens/${route.params.id}?atualizada=1`); } catch (e) { error.value = e.message; } finally { saving.value = false; } }
</script>
<template><main class="container"><RouterLink class="back-link" :to="`/viagens/${route.params.id}`">← Voltar para viagem</RouterLink><header class="page-heading"><h1>Editar viagem</h1><p>Complete ou altere as informações quando quiser.</p></header><p v-if="trip === null && !error" role="status">Carregando viagem...</p><p v-if="error" class="notice error" role="alert">{{ error }}</p><TripForm v-if="trip" mode="edit" :trip="trip" :saving="saving" @dirty="dirty = true" @cancel="cancel" @submit="save" /></main></template>
