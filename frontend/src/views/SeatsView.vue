<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
import { tripsApi } from '../services/tripsApi.js';
import { passengersApi as api } from '../services/passengersApi.js';
import { layoutApi } from '../services/layoutApi.js';
import BusFloor from '../components/BusFloor.vue';
const route = useRoute();
const trip = ref(null), passengers = ref([]), loading = ref(true), busy = ref(false), error = ref(''), success = ref('');
const selected = ref(null), editing = ref(false), moving = ref(false), target = ref(''), selectedPassengerId = ref(null);
const seatStates = ref({});
const form = reactive({ name: '', phone: '', emergencyName: '', emergencyPhone: '', amountDue: '0.00' });
const files = ref([]);
const pendingPassengerId = ref(null);
const layout = ref(null), moveNotice = ref(null), pendingSwap = ref(null);
const dragTarget = ref(null), dragValidity = ref('');
let gesture = null, ghost = null, scrollFrame = 0, floorTimer = 0, suppressClickUntil = 0, suppressedSeat = null;
const activeFloor = ref(0);
const floorName = floor => floor === 0 ? 'Piso inferior — Parte de baixo' : 'Piso superior — Parte de cima';
const bySeat = computed(() => new Map(passengers.value.filter(person => person.seatNumber != null).map(person => [person.seatNumber, person])));
const person = computed(() => selectedPassengerId.value ? passengers.value.find(p => p.id === selectedPassengerId.value) : bySeat.value.get(selected.value));
const seatItems = computed(() => layout.value?.items.filter(item => item.type === 'seat' && item.floor === activeFloor.value) || []);
const occupiedCount = computed(() => seatItems.value.filter(item => bySeat.value.has(item.number)).length);
const listedPassengers = computed(() => [...passengers.value].sort((a, b) => a.seatNumber - b.seatNumber));
const freeCount = computed(() => seatItems.value.filter(item => !bySeat.value.has(item.number) && !seatStates.value[item.number]).length);
const displayItems = computed(() => { const seats = layout.value?.items.filter(item => item.type === 'seat') || []; return seats.map(item => ({ ...item, y: [...new Set(seats.filter(seat => seat.floor === item.floor).map(seat => seat.y))].sort((a, b) => a - b).indexOf(item.y) })); });
const seatFloor = number => layout.value?.items.find(item => item.type === 'seat' && item.number === number)?.floor ?? 0;
function showPassenger(passenger) {
  activeFloor.value = seatFloor(passenger.seatNumber);
  moving.value = false;
  choose(passenger.seatNumber);
  selectedPassengerId.value = passenger.id; editing.value = false;
  for (const key of Object.keys(form)) form[key] = passenger[key] == null ? (key === 'amountDue' ? '0.00' : '') : String(passenger[key]);
  nextTick(() => document.getElementById('seat-details')?.scrollIntoView({ block: 'nearest' }));
}
async function load() {
  loading.value = true; error.value = '';
  try {
    trip.value = await tripsApi.get(route.params.id);
    if (trip.value.seatCapacity) {
      layout.value = await layoutApi.get(route.params.id);
      activeFloor.value = Math.min(activeFloor.value, layout.value.floors - 1);
      passengers.value = await api.list(route.params.id);
      seatStates.value = Object.fromEntries((await api.states(route.params.id)).map(state => [state.seatNumber, state.status]));

    }
  } catch (e) { console.error('Falha ao carregar assentos:', e); error.value = `Não foi possível carregar os assentos: ${e.message}`; }
  finally { loading.value = false; }
}
onMounted(load);
function choose(seat, event) {
  if (event?.detail && seat === suppressedSeat && Date.now() < suppressClickUntil) return;
  if (moving.value) { target.value = String(seat); nextTick(() => document.getElementById('seat-details')?.scrollIntoView({ block: 'nearest' })); return; }
  selectedPassengerId.value = null;
  selected.value = seat; editing.value = !bySeat.value.has(seat) && !seatStates.value[seat]; error.value = ''; success.value = ''; files.value = []; pendingPassengerId.value = null;
  const p = bySeat.value.get(seat);
  for (const key of Object.keys(form)) form[key] = p?.[key] == null ? (key === 'amountDue' ? '0.00' : '') : String(p[key]);
  nextTick(() => document.getElementById('seat-details')?.scrollIntoView({ block: 'nearest' }));
}
function close() { selected.value = null; selectedPassengerId.value = null; editing.value = false; moving.value = false; files.value = []; pendingPassengerId.value = null; }
function selectFloor(floor) { activeFloor.value = floor; if (!moving.value) close(); }
async function run(action, message) {
  if (busy.value) return false;
  busy.value = true; error.value = ''; success.value = '';
  try { await action(); passengers.value = await api.list(route.params.id); seatStates.value = Object.fromEntries((await api.states(route.params.id)).map(state => [state.seatNumber, state.status])); success.value = message; return true; }
  catch (e) { error.value = e.message; await load(); error.value = e.message; return false; }
  finally { busy.value = false; }
}
async function save() {
  const data = { ...form, amountDue: form.amountDue.replace(',', '.') };
  const existing = person.value;
  const ok = await run(async () => {
    const p = existing ? await api.update(route.params.id, existing.id, data) : pendingPassengerId.value ? await api.update(route.params.id, pendingPassengerId.value, data) : await api.create(route.params.id, selected.value, data);
    pendingPassengerId.value = p.id;
    for (const file of [...files.value]) {
      const encoded = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = reject; reader.readAsDataURL(file); });
      await api.addAttachment(route.params.id, p.id, { filename: file.name, mimeType: file.type, data: encoded });
      files.value = files.value.filter(item => item !== file);
    }
  }, 'Passageiro salvo.');
  if (ok) close();
}
async function remove() {
  if (!window.confirm(`Remover ${person.value.name} do assento ${selected.value}?`)) return;
  if (await run(() => api.remove(route.params.id, person.value.id), 'Passageiro removido.')) close();
}
async function move() {
  const destination = Number(target.value);
  if (!target.value || !Number.isInteger(destination) || !layout.value.items.some(item => item.type === 'seat' && item.number === destination)) { error.value = 'Escolha uma poltrona que aparece no mapa.'; return; }
  await requestMove(person.value.id, destination);
}
async function requestMove(passengerId, destination) {
  const source = passengers.value.find(item => item.id === passengerId);
  if (!source || source.seatNumber === destination) return;
  if (seatStates.value[destination]) { error.value = 'Esta poltrona está reservada ou bloqueada.'; return; }
  const other = bySeat.value.get(destination);
  if (other) {
    pendingSwap.value = { passengerId, destination, otherId: other.id, sourceName: source.name, otherName: other.name };
    nextTick(() => document.getElementById('confirm-swap')?.focus());
    return;
  }
  await commitMove(passengerId, destination, null);
}
async function commitMove(passengerId, destination, expectedOccupantId) {
  const name = passengers.value.find(item => item.id === passengerId)?.name;
  let result;
  const ok = await run(async () => { result = await api.move(route.params.id, passengerId, destination, expectedOccupantId); }, '');
  if (ok) { moveNotice.value = { name, seatNumber: destination, moveId: result.moveId }; close(); }
  else moveNotice.value = null;
  return ok;
}
async function confirmSwap() {
  const swap = pendingSwap.value;
  pendingSwap.value = null;
  if (swap) await commitMove(swap.passengerId, swap.destination, swap.otherId);
}
function cancelSwap() { pendingSwap.value = null; }
function onSeatPointerDown(number, event) {
  if (gesture || busy.value || moving.value || !bySeat.value.has(number) || event.isPrimary === false || event.button !== 0) return;
  gesture = { pointerId: event.pointerId, passengerId: bySeat.value.get(number).id, fromSeat: number, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, active: false, source: event.target.closest('.bus-seat') };
  // Keep receiving moves while the pointer crosses seats and the map scrolls.
  if (document.documentElement.setPointerCapture && event.pointerId != null) {
    try { document.documentElement.setPointerCapture(event.pointerId); } catch { /* Window listeners still handle this gesture. */ }
  }
  window.addEventListener('pointermove', onPointerMove, { passive: false });
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', cancelDrag);
  window.addEventListener('keydown', onDragKeydown);
}
function startDrag() {
  gesture.active = true;
  ghost = gesture.source.cloneNode(true);
  ghost.classList.add('seat-drag-ghost');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.style.position = 'fixed';
  ghost.style.top = '0'; ghost.style.left = '0'; ghost.style.zIndex = '9999';
  ghost.style.pointerEvents = 'none'; ghost.style.opacity = '.65'; ghost.style.cursor = 'grabbing';
  ghost.style.width = `${gesture.source.getBoundingClientRect().width}px`;
  ghost.style.height = `${gesture.source.getBoundingClientRect().height}px`;
  document.body.appendChild(ghost);
  scrollFrame = requestAnimationFrame(autoScroll);
}
function positionGhost(x, y) { if (ghost) ghost.style.transform = `translate(${x + 14}px, ${y + 14}px)`; }
function updateDragTarget(x, y) {
  if (!gesture?.active) return;
  const hit = document.elementFromPoint(x, y);
  const floorButton = hit?.closest('[data-floor]');
  const floor = floorButton == null ? null : Number(floorButton.dataset.floor);
  if (floor != null && floor !== activeFloor.value) {
    if (gesture.hoverFloor !== floor) { clearTimeout(floorTimer); gesture.hoverFloor = floor; floorTimer = setTimeout(() => { if (gesture?.active) { activeFloor.value = floor; dragTarget.value = null; dragValidity.value = ''; } }, 350); }
  } else { clearTimeout(floorTimer); gesture.hoverFloor = null; }
  const seatButton = hit?.closest('[data-seat-number]');
  const number = seatButton == null ? null : Number(seatButton.dataset.seatNumber);
  dragTarget.value = number;
  dragValidity.value = number == null ? '' : number !== gesture.fromSeat && !seatStates.value[number] ? 'drag-valid' : 'drag-invalid';
}
function onPointerMove(event) {
  if (!gesture || event.pointerId !== gesture.pointerId) return;
  gesture.x = event.clientX; gesture.y = event.clientY;
  if (!gesture.active && Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) > 8) startDrag();
  if (gesture.active) { event.preventDefault(); positionGhost(event.clientX, event.clientY); updateDragTarget(event.clientX, event.clientY); }
}
function autoScroll() {
  if (!gesture?.active) return;
  const edge = 90, y = gesture.y;
  const delta = y < edge ? -Math.min(18, (edge - y) / 4) : y > window.innerHeight - edge ? Math.min(18, (y - window.innerHeight + edge) / 4) : 0;
  if (delta) { window.scrollBy(0, delta); updateDragTarget(gesture.x, gesture.y); }
  scrollFrame = requestAnimationFrame(autoScroll);
}
function finishDrag() {
  const current = gesture;
  clearTimeout(floorTimer); cancelAnimationFrame(scrollFrame);
  if (current?.pointerId != null && document.documentElement.hasPointerCapture?.(current.pointerId)) document.documentElement.releasePointerCapture(current.pointerId);
  window.removeEventListener('pointermove', onPointerMove);
  window.removeEventListener('pointerup', onPointerUp);
  window.removeEventListener('pointercancel', cancelDrag);
  window.removeEventListener('keydown', onDragKeydown);
  ghost?.remove(); ghost = null; gesture = null;
  dragTarget.value = null; dragValidity.value = '';
  if (current?.active) { suppressedSeat = current.fromSeat; suppressClickUntil = Date.now() + 400; }
  return current;
}
function onPointerUp(event) {
  if (!gesture || event.pointerId !== gesture.pointerId) return;
  updateDragTarget(event.clientX, event.clientY);
  const destination = dragValidity.value === 'drag-valid' ? dragTarget.value : null;
  const current = finishDrag();
  if (current.active && destination != null) requestMove(current.passengerId, destination);
}
function cancelDrag() { finishDrag(); }
function onDragKeydown(event) { if (event.key === 'Escape') cancelDrag(); }
onBeforeUnmount(cancelDrag);
async function changeState(status) { await run(() => api.setState(route.params.id, selected.value, status), `Poltrona ${status === 'free' ? 'liberada' : status === 'reserved' ? 'reservada' : 'bloqueada'}.`); }
function pickFiles(event) {
  const chosen = Array.from(event.target.files || []);
  if (chosen.some(file => !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024)) { error.value = 'Escolha fotos JPG, PNG ou WebP de até 5 MB cada.'; event.target.value = ''; return; }
  files.value.push(...chosen); event.target.value = '';
}
async function undo() {
  const notice = moveNotice.value;
  if (!notice) return;
  await run(() => api.undo(route.params.id, notice.moveId), 'Movimento desfeito.');
  moveNotice.value = null;
}
</script>
<template>
<main class="container">
  <RouterLink class="back-link" :to="`/viagens/${route.params.id}`">← Voltar para a viagem</RouterLink>
  <header class="page-heading"><h1>Assentos da viagem</h1><p v-if="trip">{{ trip.destination || 'Viagem em planejamento' }}</p></header>
  <p v-if="loading" role="status">Carregando assentos...</p>
  <p v-if="error" class="notice error" role="alert">{{ error }}</p>
  <p v-if="success" class="notice success" role="status">{{ success }}</p>
  <section v-if="trip && !trip.seatCapacity" class="card empty"><h2>Defina a capacidade do ônibus</h2><p>Informe quantos assentos há na viagem para montar o mapa.</p><RouterLink class="button primary" :to="`/viagens/${trip.id}/editar`">Editar viagem</RouterLink></section>
  <div v-if="moveNotice" class="move-notice" role="status">{{ moveNotice.name }} foi movido para a poltrona {{ moveNotice.seatNumber }}. <button type="button" :disabled="busy" @click="undo">Desfazer</button></div>
  <template v-if="trip && layout">
    <div class="management-grid">
      <aside class="side-panel summary-panel card" aria-label="Resumo e legenda"><h2>Ocupação</h2><p class="count"><strong>{{ occupiedCount }}</strong> de {{ seatItems.length }} poltronas ocupadas neste piso</p><p>{{ freeCount }} livres</p><p class="total-count">{{ passengers.length }} passageiros na viagem</p><h3>Legenda</h3><ul class="legend"><li><span class="swatch free"></span>Livre</li><li><span class="swatch occupied"></span>Ocupada</li><li><span class="swatch reserved"></span>Reservada</li><li><span class="swatch blocked"></span>Bloqueada</li></ul></aside>
      <div class="map-column"><h2 class="map-heading">Mapa do ônibus</h2><nav v-if="layout.floors === 2" class="floor-selector" aria-label="Selecionar piso"><button v-for="floor in [1, 0]" :key="floor" type="button" class="button" :data-floor="floor" :class="activeFloor === floor ? 'primary' : 'subtle'" :aria-current="activeFloor === floor ? 'true' : undefined" @click="selectFloor(floor)">{{ floorName(floor) }}</button></nav><div class="map-viewport"><div class="fixed-map"><BusFloor :show-heading="false" :items="displayItems" :floor="activeFloor" :single-floor="layout.floors === 1" :by-seat="bySeat" :seat-states="seatStates" :selected="selected" :drag-target="dragTarget" :drag-validity="dragValidity" @choose="choose" @seat-pointerdown="onSeatPointerDown" /></div></div></div>
      <aside class="side-panel passenger-panel card" aria-label="Lista de passageiros"><h2>Passageiros</h2><p v-if="!listedPassengers.length">Nenhum passageiro cadastrado</p><ol v-else class="passenger-list"><li v-for="passenger in listedPassengers" :key="passenger.id"><button type="button" class="passenger-entry" :aria-current="selected === passenger.seatNumber ? 'true' : undefined" @click="showPassenger(passenger)"><span class="seat-number">{{ String(passenger.seatNumber).padStart(2, '0') }}</span><span aria-hidden="true">—</span><span>{{ passenger.name }}</span></button></li></ol></aside>
    </div>
  </template>
  <section v-if="selected && !moving" id="seat-details" class="card seat-panel" aria-label="Dados do passageiro ou poltrona">
    <div class="panel-heading"><h2>Poltrona {{ selected }}</h2><button type="button" class="button subtle" @click="close">Fechar</button></div>
    <template v-if="person && !editing"><dl><dt>Passageiro</dt><dd>{{ person.name }}</dd><dt>Telefone</dt><dd>{{ person.phone }}</dd><dt>Contato de emergência</dt><dd>{{ person.emergencyName }} · {{ person.emergencyPhone }}</dd><dt>Falta pagar</dt><dd>R$ {{ Number(person.amountDue).toFixed(2).replace('.', ',') }}</dd></dl>
      <h3>Fotos de documentos</h3><p v-if="!person.attachments.length">Nenhuma foto anexada.</p><ul><li v-for="file in person.attachments" :key="file.id"><a :href="api.attachmentUrl(route.params.id, person.id, file.id)" target="_blank" rel="noopener">Ver {{ file.filename }}</a> <button type="button" class="button danger-outline" :disabled="busy" @click="deleteAttachment(file)">Excluir foto</button></li></ul>
      <div class="actions"><button type="button" class="button primary" @click="editing = true">Editar passageiro</button><button type="button" class="button subtle" @click="moving = true; target = ''">Escolher poltrona</button><button type="button" class="button danger-outline" :disabled="busy" @click="remove">Remover passageiro</button></div>
    </template>
    <div v-else-if="!editing && selected" class="actions"><button v-if="seatStates[selected]" type="button" class="button subtle" :disabled="busy" @click="changeState('free')">Liberar poltrona</button><template v-else><button type="button" class="button subtle" :disabled="busy" @click="changeState('reserved')">Reservar</button><button type="button" class="button subtle" :disabled="busy" @click="changeState('blocked')">Bloquear</button></template><button v-if="!seatStates[selected]" type="button" class="button primary" @click="editing = true">Cadastrar passageiro</button></div>
    <form v-else @submit.prevent="save"><h3>{{ person ? 'Editar passageiro' : 'Cadastrar passageiro' }}</h3>
      <label for="passenger-name">Nome do passageiro</label><input id="passenger-name" v-model="form.name" required maxlength="255" />
      <label for="passenger-phone">Telefone do passageiro</label><input id="passenger-phone" v-model="form.phone" type="tel" maxlength="30" />
      <label for="emergency-name">Nome do contato de emergência (não viajará)</label><input id="emergency-name" v-model="form.emergencyName" maxlength="255" />
      <label for="emergency-phone">Telefone do contato de emergência</label><input id="emergency-phone" v-model="form.emergencyPhone" type="tel" maxlength="30" />
      <label for="amount-due">Valor que falta pagar (R$)</label><input id="amount-due" v-model="form.amountDue" required inputmode="decimal" />
      <label for="documents">Fotos de documentos (JPG, PNG ou WebP; até 5 MB cada)</label><input id="documents" type="file" accept="image/jpeg,image/png,image/webp" multiple @change="pickFiles" />
      <ul><li v-for="(file, index) in files" :key="index">{{ file.name }} <button type="button" @click="files.splice(index, 1)">Retirar</button></li></ul>
      <div class="actions"><button class="button primary" type="submit" :disabled="busy">{{ busy ? 'Salvando...' : 'Salvar passageiro' }}</button><button type="button" class="button subtle" @click="editing = false; !person && close()">Cancelar</button></div>
    </form>
  </section>
  <section v-if="moving && person" id="seat-details" class="card seat-panel"><h2>Mover {{ person.name }}</h2><p>Escolha a poltrona no mapa ou digite o número.</p><label for="target-seat">Poltrona de destino</label><input id="target-seat" v-model="target" type="number" min="1" /><div class="actions"><button class="button primary" :disabled="busy" @click="move">{{ busy ? 'Movendo...' : 'Confirmar mudança' }}</button><button class="button subtle" @click="moving = false">Cancelar</button></div></section>
  <div v-if="pendingSwap" class="swap-backdrop" @click.self="cancelSwap"><section class="card swap-dialog" role="dialog" aria-modal="true" aria-labelledby="swap-title" @keydown.esc="cancelSwap"><h2 id="swap-title">Trocar passageiros?</h2><p>Trocar as poltronas de {{ pendingSwap.sourceName }} e {{ pendingSwap.otherName }}?</p><div class="actions"><button id="confirm-swap" type="button" class="button primary" :disabled="busy" @click="confirmSwap">Confirmar troca</button><button type="button" class="button subtle" @click="cancelSwap">Cancelar</button></div></section></div>
</main>
</template>
<style scoped>
.floor-selector{display:flex;justify-content:center;gap:.75rem;flex-wrap:wrap;margin:1.5rem auto}.floor-selector .button{min-width:10rem;min-height:3rem;font-size:1rem}.seat-panel select{min-height:3rem;min-width:12rem;padding:.5rem;border:2px solid #aab8a8;border-radius:.6rem}
.seat-map{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:1rem;max-width:760px;margin:2rem auto}.seat{aspect-ratio:1;border:3px solid #35845c;background:#e8f5e9;color:#174b34;border-radius:.8rem;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1.2}.seat strong{font-size:1.8rem}.seat span{font-size:.8rem;font-weight:700}.seat.occupied{background:#fde9dc;border-color:#bb6539;color:#763815}.seat.selected{background:#dae8ff;border-color:#315db0;color:#173f86}.seat-panel{max-width:760px;margin:2rem auto}.seat-panel label{display:block;font-weight:700;margin:1rem 0 .3rem}.seat-panel input{width:100%;min-height:3rem;border:2px solid #aab8a8;border-radius:.6rem;padding:.5rem}.seat-panel dl{display:grid;grid-template-columns:max-content 1fr;gap:.5rem 1rem}.seat-panel dt{font-weight:700}.seat-panel dd{margin:0}.seat-panel li{margin:.6rem 0}.panel-heading{display:flex;justify-content:space-between;align-items:center;gap:1rem}@media(max-width:500px){.seat-map{grid-template-columns:repeat(3,1fr);gap:.6rem}.seat-panel dl{grid-template-columns:1fr}}
.container{width:min(100% - 2rem,1680px)}.management-grid{display:grid;grid-template-columns:minmax(190px,240px) minmax(440px,1fr) minmax(220px,280px);gap:1rem;align-items:start;margin-top:1.5rem}.map-column{min-width:0}.map-viewport{overflow-x:auto;overflow-y:visible;padding:.3rem 0 1rem}.zoomed-map{min-width:400px}.side-panel{position:sticky;top:1rem;max-height:calc(100dvh - 2rem);overflow:auto;padding:1.1rem}.side-panel h2{font-size:1.25rem;margin:0 0 .8rem}.side-panel h3{font-size:1.05rem;margin:1.4rem 0 .6rem}.side-panel p{margin:.5rem 0}.count strong{font-size:2rem;color:#206347}.total-count{border-top:1px solid #dce7dc;padding-top:.7rem}.legend{list-style:none;padding:0;margin:0}.legend li{display:flex;align-items:center;gap:.6rem;margin:.5rem 0}.swatch{width:1.2rem;height:1.2rem;border:2px solid;border-radius:.4rem;flex:none}.swatch.free{background:#d6eddd;border-color:#2a694b}.swatch.occupied{background:#f7d9c6;border-color:#9a4f2d}.swatch.reserved{background:#eee2f5;border-color:#755b9a}.swatch.blocked{background:#dfe3e5;border-color:#5f6870}.passenger-panel label{display:block;font-weight:700;font-size:.9rem}.passenger-panel input{width:100%;min-height:2.8rem;border:2px solid #aab8a8;border-radius:.6rem;padding:.4rem .6rem}.passenger-list{list-style:none;padding:0;margin:1rem 0}.passenger-list li{padding:.75rem 0;border-top:1px solid #e1e8dd}.passenger-list strong,.passenger-list small{display:block;overflow-wrap:anywhere}.passenger-list small{color:#526055}.passenger-list li[draggable=true]{cursor:grab}.passenger-actions{display:flex;gap:.4rem;margin-top:.5rem}.passenger-actions button{min-height:2.5rem;padding:.3rem .65rem;border:1px solid #a8c4ae;border-radius:.5rem;background:#eff5ed;color:#194c36;font:inherit;font-weight:700}.passenger-actions button:disabled{opacity:.5;cursor:default}.drag-hint{font-size:.85rem;color:#526055}.zoom-controls{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:.4rem;margin:.7rem 0}.zoom-controls .button{min-height:2.75rem;padding:.35rem .7rem}.zoom-controls output{min-width:3.7rem;text-align:center;font-weight:700}.floor-selector{margin:.3rem auto .7rem}
@media(max-width:900px){.management-grid{grid-template-columns:minmax(0,1fr) minmax(250px,300px)}.summary-panel{grid-column:1/-1;display:flex;align-items:center;flex-wrap:wrap;gap:.5rem 1rem;position:static;max-height:none}.summary-panel h2,.summary-panel h3{margin:0}.summary-panel .legend{display:flex;flex-wrap:wrap;gap:.2rem .8rem}.summary-panel .total-count{border:0;padding:0}.passenger-panel{grid-column:2;grid-row:2}.map-column{grid-column:1;grid-row:2}}
@media(max-width:760px){.management-grid{display:flex;flex-direction:column}.map-column,.side-panel{width:100%}.passenger-panel{order:1;position:static;max-height:none}.map-column{order:2}.summary-panel{order:3}.map-viewport{max-width:100%}.floor-selector .button{flex:1;min-width:9rem}}
@media(max-width:440px){.container{width:min(100% - 1rem,1680px)}.zoomed-map{min-width:370px}.zoom-controls .button{font-size:.85rem}.summary-panel{display:block}.summary-panel .legend{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}}
.fixed-map{zoom:1.3;min-width:440px}.map-viewport{scrollbar-gutter:stable}.passenger-panel{padding:1.1rem}.passenger-list{margin:.65rem 0;padding:0;list-style:none}.passenger-list li{margin:.35rem 0;padding:.45rem .6rem;border:1px solid #e1e8dd;border-radius:.6rem;background:#f8faf7;cursor:grab}.passenger-entry{display:flex;align-items:baseline;gap:.45rem;width:100%;padding:.35rem 0;border:0;background:transparent;color:#194c36;text-align:left;font:inherit;cursor:pointer}.passenger-entry:hover,.passenger-entry[aria-current="true"]{text-decoration:underline}.passenger-entry:focus-visible{outline:3px solid #a85615;outline-offset:2px}.seat-number{font-weight:700;min-width:1.6rem}.map-heading{margin:0;text-align:center;font-size:1.25rem}.map-column{padding-top:1.1rem}
.passenger-list li{cursor:default}.move-notice{display:flex;align-items:center;gap:.6rem;flex-wrap:wrap;margin:1rem 0;padding:.65rem .9rem;border:1px solid #b5d4bd;border-radius:.6rem;background:#eff8f0;color:#194c36}.move-notice button{border:0;background:transparent;color:inherit;font:inherit;font-weight:700;text-decoration:underline;cursor:pointer}.swap-backdrop{position:fixed;inset:0;z-index:10000;display:grid;place-items:center;padding:1rem;background:#17271baa}.swap-dialog{width:min(100%,440px);padding:1.4rem}.swap-dialog h2{margin-top:0}
</style>
