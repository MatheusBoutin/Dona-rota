<script setup>
import { formatDate, formatMoney, tripName, creationDate } from '../utils/format.js';
defineProps({ trip: { type: Object, required: true } });
</script>
<template>
  <article class="card trip-card">
    <h2>{{ trip.destination || 'Destino ainda não definido' }}</h2>
    <p>{{ trip.closedAt ? 'Encerrada' : 'Em andamento' }}</p>
    <p v-if="!trip.destination">{{ tripName(trip) }} · criada em {{ creationDate(trip) }}</p>
    <dl><div><dt>Data da viagem</dt><dd>{{ formatDate(trip.travelDate) }}</dd></div><div><dt>Assentos</dt><dd>{{ trip.seatCapacity ?? 'Assentos ainda não definidos' }}</dd></div><div><dt>Meta de arrecadação</dt><dd>{{ formatMoney(trip.fundraisingGoal) }}</dd></div></dl>
    <RouterLink class="button primary" :to="`/viagens/${trip.id}`">Ver viagem</RouterLink>
  </article>
</template>
