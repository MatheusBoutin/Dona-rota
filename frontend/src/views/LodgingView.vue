<script setup>
import { computed, nextTick, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { lodgingApi as api } from '../services/lodgingApi.js';
import { financeApi } from '../services/financeApi.js';
import { usePointerDrag } from '../composables/usePointerDrag.js';
import LodgingBed from '../components/LodgingBed.vue';

const route = useRoute();
const id = route.params.id;
const data = ref(null), busy = ref(false), error = ref(''), notice = ref('');
const panel = ref(null), panelHeading = ref(null);
const roomForm = ref({}), preferenceForm = ref({}), destination = ref(null), swapGuest = ref(null);
const highlighted = ref(null);
let returnFocus;

const byRoom = computed(() => {
  const rooms = new Map();
  for (const passenger of data.value?.passengers || []) {
    if (passenger.roomId == null) continue;
    if (!rooms.has(passenger.roomId)) rooms.set(passenger.roomId, []);
    rooms.get(passenger.roomId).push(passenger);
  }
  return rooms;
});
const guests = roomId => byRoom.value.get(roomId) || [];
const waiting = computed(() => data.value?.passengers.filter(p => p.roomId == null && !p.lodgingOptOut) || []);
const optedOut = computed(() => data.value?.passengers.filter(p => p.lodgingOptOut) || []);
const guestCount = computed(() => data.value ? data.value.passengers.length - waiting.value.length - optedOut.value.length : 0);
const freeCount = computed(() => (data.value?.rooms.reduce((sum, room) => sum + room.capacity, 0) || 0) - guestCount.value);
const roomLabels = computed(() => {
  const labels = new Map(), counts = new Map();
  for (const room of data.value?.rooms || []) {
    const label = room.number ? 'Quarto ' + room.number : room.label || 'Quarto ' + String(room.id).padStart(2, '0');
    labels.set(room.id, label);
    counts.set(label, (counts.get(label) || 0) + 1);
  }
  for (const [id, label] of labels) if (counts.get(label) > 1) labels.set(id, label + ' · Ref. ' + id);
  return labels;
});
const roomLabel = room => roomLabels.value.get(room?.id) || '';
const roomById = roomId => data.value?.rooms.find(room => room.id === roomId);
const isFull = room => room && guests(room.id).length >= room.capacity;
const selectedRoom = computed(() => roomById(destination.value));
const movingGuest = computed(() => data.value?.passengers.find(person => person.id === panel.value?.passengerId));
const hotelCurrency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

async function run(action, message = '') {
  if (busy.value) return false;
  busy.value = true;
  error.value = '';
  notice.value = '';
  try {
    data.value = await action();
    notice.value = message;
    return true;
  } catch (cause) {
    error.value = cause instanceof TypeError ? 'Não foi possível conectar. Tente novamente.' : cause.message;
    return false;
  } finally {
    busy.value = false;
  }
}
const load = () => run(() => api.get(id));
onMounted(load);

function open(next, keepFocus = false) {
  if (busy.value) return;
  if (!keepFocus) returnFocus = document.activeElement;
  error.value = '';
  panel.value = next;
  nextTick(() => panelHeading.value?.focus());
}
function close() {
  if (busy.value) return;
  panel.value = null;
  nextTick(() => {
    if (returnFocus?.isConnected) returnFocus.focus();
    else document.getElementById('lodging-title')?.focus();
  });
}
function editRoom(room) {
  roomForm.value = {
    number: room?.number ?? '', floor: room?.floor ?? '',
    capacity: room?.capacity ?? 2, notes: room?.notes ?? '',
  };
  open({ type: 'room', roomId: room?.id ?? null });
}
async function saveRoom() {
  if (await run(() => api.saveRoom(id, panel.value.roomId, roomForm.value), 'Quarto salvo.')) close();
}
async function deleteRoom() {
  if (await run(() => api.deleteRoom(id, panel.value.roomId), 'Quarto excluído.')) close();
}
function editPreferences(person, keepFocus = false) {
  preferenceForm.value = { lodgingNotes: person.lodgingNotes ?? '' };
  open({ type: 'preferences', passengerId: person.id }, keepFocus);
}
async function savePreferences() {
  if (await run(() => api.preferences(id, movingGuest.value.id, preferenceForm.value), 'Observações salvas.')) close();
}
function selectPerson(person, event, roomId = null) {
  if (drag.suppressClick(event, person.id)) return;
  destination.value = roomId;
  swapGuest.value = null;
  open({ type: person.lodgingOptOut ? 'optedOut' : 'move', passengerId: person.id });
}
async function setHotelUse(person, lodgingOptOut, confirmation) {
  const payload = { lodgingOptOut, ...(confirmation ? { confirmation } : {}) };
  if (await run(() => api.preferences(id, person.id, payload),
    lodgingOptOut ? 'Passageiro marcado como não utilizará hotel.' : 'Passageiro retornou para Aguardando quarto.')) {
    if (panel.value) close();
  }
}
async function requestHotelUse(person, optOut = true) {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  let hotel;
  try { hotel = await financeApi.get(id, person.id, 'hotel'); }
  catch (cause) { error.value = cause.message; return; }
  finally { busy.value = false; }
  if (Number(hotel.totalPaid) > 0 || (optOut ? person.roomId != null || hotel.agreedAmount != null : hotel.referenceAmount != null)) {
    open({
      type: 'hotelUseConfirm', passengerId: person.id, optOut,
      confirmation: { roomId: person.roomId, agreedAmount: hotel.agreedAmount, totalPaid: hotel.totalPaid },
    }, Boolean(panel.value));
  } else await setHotelUse(person, optOut);
}
async function move(person, roomId, swapPassengerId = null, closePanel = true) {
  const changed = await run(() => api.move(id, person.id, { roomId, fromRoomId: person.roomId, swapPassengerId }),
    swapPassengerId ? 'Hóspedes trocados.' : roomId == null ? 'Hóspede retirado do quarto.' : 'Hospedagem atualizada.');
  if (changed && closePanel) close();
}
function selectDestination() {
  const person = movingGuest.value;
  const room = selectedRoom.value;
  if (!person || !room) return;
  if (isFull(room)) {
    const other = guests(room.id).find(guest => guest.id === swapGuest.value);
    if (other && person.roomId != null) confirmSwap(person, room, other, true);
  } else move(person, room.id);
}
function confirmSwap(person, room, other, keepFocus = false) {
  open({ type: 'swap', passengerId: person.id, roomId: room.id, other }, keepFocus);
}

const drag = usePointerDrag({
  hitTest(hit, person) {
    if (!person.lodgingOptOut && hit?.closest('[data-opt-out-drop]')) {
      highlighted.value = 'optedOut';
      return { category: 'optedOut' };
    }
    if ((person.roomId != null || person.lodgingOptOut) && hit?.closest('[data-waiting-drop]')) {
      highlighted.value = 'waiting';
      return { category: 'waiting' };
    }
    const roomElement = hit?.closest('[data-room-id]');
    const room = roomById(Number(roomElement?.dataset.roomId));
    if (!room || person.lodgingOptOut || room.id === person.roomId || (isFull(room) && person.roomId == null)) {
      highlighted.value = null;
      return null;
    }
    highlighted.value = room.id;
    const guestId = Number(hit.closest('[data-guest-id]')?.dataset.guestId);
    return { room, other: guests(room.id).find(guest => guest.id === guestId) };
  },
  drop(person, { room, other, category }) {
    if (category === 'optedOut') requestHotelUse(person);
    else if (category === 'waiting' && person.lodgingOptOut) setHotelUse(person, false);
    else if (category === 'waiting') move(person, null, null, false);
    else if (!isFull(room)) move(person, room.id, null, false);
    else if (other) confirmSwap(person, room, other);
    else selectPerson(person, null, room.id);
  },
  clear() { highlighted.value = null; },
});
function startDrag(person, event) {
  if (!busy.value && !panel.value) drag.begin(event, event.currentTarget, person.id, person);
}
</script>

<template>
  <main class="container lodging">
    <RouterLink class="back-link" :to="'/viagens/' + id">← Voltar para a viagem</RouterLink>
    <header class="page-heading">
      <h1 id="lodging-title" tabindex="-1">Hospedagem</h1>
      <p v-if="data">{{ data.trip.destination || 'Viagem em planejamento' }}</p>
    </header>

    <p v-if="busy && !data" role="status">Carregando hospedagem…</p>
    <p v-if="error" class="notice error" role="alert">{{ error }}</p>
    <p v-if="notice" class="notice success" role="status">{{ notice }}</p>
    <button v-if="error && !data" type="button" class="button subtle" @click="load">Tentar novamente</button>

    <template v-if="data">
      <dl class="indicators" aria-label="Resumo da hospedagem">
        <div><dt>Quartos</dt><dd>{{ data.rooms.length }}</dd></div>
        <div><dt>Hóspedes</dt><dd>{{ guestCount }}</dd></div>
        <div><dt>Vagas livres</dt><dd>{{ freeCount }}</dd></div>
        <div><dt>Aguardando quarto</dt><dd>{{ waiting.length }}</dd></div>
        <div><dt>Não utilizará hotel</dt><dd>{{ optedOut.length }}</dd></div>
      </dl>
      <div class="toolbar">
        <button v-if="!data.trip.closedAt" type="button" class="button primary" :disabled="busy" @click="editRoom()">Adicionar quarto</button>
      </div>

      <section v-if="panel" class="card editor" aria-labelledby="lodging-panel-title" @keydown.esc.prevent="close">
        <template v-if="panel.type === 'room'">
          <h2 id="lodging-panel-title" ref="panelHeading" tabindex="-1">{{ panel.roomId == null ? 'Adicionar quarto' : 'Editar quarto' }}</h2>
          <form @submit.prevent="saveRoom">
            <div class="fields">
              <label>Número do quarto <input v-model="roomForm.number" maxlength="30" :disabled="busy" /></label>
              <label>Andar <input v-model="roomForm.floor" maxlength="30" :disabled="busy" /></label>
              <label>Capacidade <input v-model.number="roomForm.capacity" type="number" min="1" max="100" step="1" list="room-capacities" required :disabled="busy" /></label>
              <datalist id="room-capacities">
                <option value="1" label="Individual" /><option value="2" label="Duplo" />
                <option value="3" label="Triplo" /><option value="4" label="Quádruplo" />
              </datalist>
            </div>
            <label>Observações do quarto <textarea v-model="roomForm.notes" maxlength="800" rows="3" :disabled="busy" /></label>
            <div class="actions"><button type="submit" class="button primary" :disabled="busy">Salvar quarto</button><button type="button" class="button subtle" :disabled="busy" @click="close">Cancelar</button></div>
          </form>
        </template>

        <template v-else-if="panel.type === 'delete'">
          <h2 id="lodging-panel-title" ref="panelHeading" tabindex="-1">Excluir quarto?</h2>
          <p>{{ roomLabel(roomById(panel.roomId)) }}</p>
          <div class="actions"><button type="button" class="button danger" :disabled="busy" @click="deleteRoom">Excluir quarto</button><button type="button" class="button subtle" :disabled="busy" @click="close">Cancelar</button></div>
        </template>

        <template v-else-if="movingGuest">
          <h2 id="lodging-panel-title" ref="panelHeading" tabindex="-1">{{ movingGuest.name }}</h2>
          <form v-if="panel.type === 'preferences'" @submit.prevent="savePreferences">
            <label>Observações de hospedagem
              <textarea v-model="preferenceForm.lodgingNotes" maxlength="800" rows="4" :disabled="busy" />
            </label>
            <div class="actions"><button type="submit" class="button primary" :disabled="busy">Salvar observações</button><button type="button" class="button subtle" :disabled="busy" @click="close">Cancelar</button></div>
          </form>

          <template v-else-if="panel.type === 'hotelUseConfirm'">
            <p v-if="panel.confirmation.roomId != null">A vaga em {{ roomLabel(roomById(panel.confirmation.roomId)) }} será liberada.</p>
            <p v-if="!panel.optOut">A cobrança anterior de hotel volta a valer e os pagamentos registrados serão preservados.</p>
            <p v-else-if="panel.confirmation.agreedAmount != null || Number(panel.confirmation.totalPaid) > 0">
              <template v-if="Number(panel.confirmation.totalPaid) > 0">O valor já recebido de {{ hotelCurrency.format(Number(panel.confirmation.totalPaid)) }} ficará registrado como excedente.</template>
              <template v-else>A cobrança de hotel será zerada.</template>
              Os pagamentos registrados serão preservados.
            </p>
            <div class="actions">
              <button type="button" class="button primary" :disabled="busy" @click="setHotelUse(movingGuest, panel.optOut, panel.confirmation)">{{ panel.optOut ? 'Confirmar que não utilizará hotel' : 'Confirmar retorno à hospedagem' }}</button>
              <button type="button" class="button subtle" :disabled="busy" @click="close">Cancelar</button>
            </div>
          </template>

          <template v-else-if="panel.type === 'optedOut'">
            <div class="actions">
              <button type="button" class="button primary" :disabled="busy" @click="requestHotelUse(movingGuest, false)">Voltar para Aguardando quarto</button>
              <button type="button" class="button subtle" :disabled="busy" @click="editPreferences(movingGuest, true)">Editar observações</button>
              <button type="button" class="button subtle" :disabled="busy" @click="close">Fechar</button>
            </div>
          </template>

          <template v-else-if="panel.type === 'swap'">
            <p>Trocar de quarto com {{ panel.other.name }}?</p>
            <div class="actions">
              <button type="button" class="button primary" :disabled="busy" @click="move(movingGuest, panel.roomId, panel.other.id)">Confirmar troca</button>
              <button type="button" class="button subtle" :disabled="busy" @click="close">Cancelar</button>
            </div>
          </template>

          <form v-else @submit.prevent="selectDestination">
            <label>Quarto de destino
              <select v-model="destination" :disabled="busy" @change="swapGuest = null">
                <option :value="null">Selecione um quarto</option>
                <option v-for="room in data.rooms.filter(room => room.id !== movingGuest.roomId)" :key="room.id" :value="room.id"
                  :disabled="!movingGuest.roomId && isFull(room)">{{ roomLabel(room) }}{{ isFull(room) ? ' (lotado)' : '' }}</option>
              </select>
            </label>
            <label v-if="selectedRoom && isFull(selectedRoom)">Trocar com
              <select v-model="swapGuest" :disabled="busy">
                <option :value="null">Selecione um hóspede</option>
                <option v-for="person in guests(destination)" :key="person.id" :value="person.id">{{ person.name }}</option>
              </select>
            </label>
            <div class="actions">
              <button type="submit" class="button primary" :disabled="busy || !destination || (isFull(selectedRoom) && !swapGuest)">Realocar</button>
              <button v-if="movingGuest.roomId != null" type="button" class="button subtle" :disabled="busy" @click="move(movingGuest, null)">Retirar do quarto</button>
              <button type="button" class="button subtle" :disabled="busy" @click="editPreferences(movingGuest, true)">Editar observações</button>
              <RouterLink class="button subtle" :to="`/viagens/${id}/pagamentos/${movingGuest.id}`">Pagamentos</RouterLink>
              <button type="button" class="button subtle" :disabled="busy" @click="requestHotelUse(movingGuest)">Não utilizará hotel</button>
              <button type="button" class="button subtle" :disabled="busy" @click="close">Fechar</button>
            </div>
          </form>
        </template>
      </section>

      <div class="lodging-grid">
        <aside class="queue">
          <section class="card queue-category" :class="{ highlighted: highlighted === 'waiting' }" data-waiting-drop aria-labelledby="waiting-title">
            <h2 id="waiting-title">Aguardando quarto</h2>
            <p v-if="!waiting.length">Nenhum passageiro aguardando.</p>
            <ul v-else class="people">
              <li v-for="person in waiting" :key="person.id">
                <span v-if="data.trip.closedAt" class="person">
                  {{ person.name }}
                </span><button v-else type="button" class="person movable" :disabled="busy" @click="selectPerson(person, $event)" @pointerdown="startDrag(person, $event)">
                  {{ person.name }}
                </button>
                <small v-if="data.trip.closedAt && person.lodgingNotes">{{ person.lodgingNotes }}</small><button v-if="!data.trip.closedAt && person.lodgingNotes" type="button" class="note" :aria-label="'Observações de hospedagem de ' + person.name" title="Observações de hospedagem" :disabled="busy" @click="editPreferences(person)">
                  <span aria-hidden="true">✎</span>
                </button>
              </li>
            </ul>
          </section>
          <section class="card queue-category" :class="{ highlighted: highlighted === 'optedOut' }" data-opt-out-drop aria-labelledby="opt-out-title">
            <h2 id="opt-out-title">Não utilizará hotel</h2>
            <p v-if="!optedOut.length">Nenhum passageiro nesta categoria.</p>
            <ul v-else class="people">
              <li v-for="person in optedOut" :key="person.id">
                <span v-if="data.trip.closedAt" class="person">{{ person.name }}</span><button v-else type="button" class="person movable" :disabled="busy" @click="selectPerson(person, $event)" @pointerdown="startDrag(person, $event)">{{ person.name }}</button>
                <small v-if="data.trip.closedAt && person.lodgingNotes">{{ person.lodgingNotes }}</small><button v-if="!data.trip.closedAt && person.lodgingNotes" type="button" class="note" :aria-label="'Observações de hospedagem de ' + person.name" title="Observações de hospedagem" :disabled="busy" @click="editPreferences(person)"><span aria-hidden="true">✎</span></button>
              </li>
            </ul>
          </section>
        </aside>

        <section class="rooms" aria-label="Quartos">
          <p v-if="!data.rooms.length" class="card">Nenhum quarto cadastrado.</p>
          <article v-for="room in data.rooms" :key="room.id" class="card room" :class="{ highlighted: highlighted === room.id }" :data-room-id="room.id">
            <header>
              <h2>{{ roomLabel(room) }}</h2>
              <p>{{ guests(room.id).length }} de {{ room.capacity }} vagas ocupadas<span v-if="room.floor"> · Andar {{ room.floor }}</span></p>
              <p v-if="room.notes" class="room-notes">{{ room.notes }}</p>
            </header>
            <ul class="beds">
              <li v-for="person in guests(room.id)" :key="person.id" class="bed-space" :data-guest-id="person.id">
                <span v-if="data.trip.closedAt" class="person">
                  <LodgingBed occupied /> {{ person.name }}
                </span><button v-else type="button" class="person movable" :disabled="busy" @click="selectPerson(person, $event)" @pointerdown="startDrag(person, $event)">
                  <LodgingBed occupied /> {{ person.name }}
                </button>
                <small v-if="data.trip.closedAt && person.lodgingNotes">{{ person.lodgingNotes }}</small><button v-if="!data.trip.closedAt && person.lodgingNotes" type="button" class="note" :aria-label="'Observações de hospedagem de ' + person.name" title="Observações de hospedagem" :disabled="busy" @click="editPreferences(person)"><span aria-hidden="true">✎</span></button>
                <button v-if="!data.trip.closedAt" type="button" class="note" :aria-label="'Retirar ' + person.name + ' do quarto'" title="Retirar do quarto" :disabled="busy" @click="move(person, null)">
                  <span aria-hidden="true">×</span>
                </button>
              </li>
              <li v-for="i in (room.capacity - guests(room.id).length)" :key="'free-' + i" class="bed-space free"><LodgingBed /> Vaga livre</li>
            </ul>
            <div v-if="!data.trip.closedAt" class="actions">
              <button type="button" class="button subtle" :aria-label="'Editar ' + roomLabel(room)" :disabled="busy" @click="editRoom(room)">Editar quarto</button>
              <button type="button" class="button danger-outline" :aria-label="'Excluir ' + roomLabel(room)" :disabled="busy || guests(room.id).length > 0" @click="open({ type: 'delete', roomId: room.id })">Excluir</button>
            </div>
          </article>
        </section>
      </div>
    </template>
  </main>
</template>

<style scoped>
.lodging{width:min(100% - 2rem,1360px)}
.indicators{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:.75rem;margin:0 0 1rem}
.indicators div{padding:.75rem 1rem;background:#edf4ee;border:1px solid #d3e2d5;border-radius:.75rem}
.indicators dd{margin:0;color:#194c36;font-size:1.65rem;font-weight:700}
.toolbar{display:flex;flex-wrap:wrap;gap:.75rem;margin-bottom:1rem}
.lodging-grid{display:grid;grid-template-columns:minmax(220px,290px) minmax(0,1fr);gap:1rem;align-items:start}
.queue{display:grid;gap:1rem;min-width:0}
.queue-category,.room,.editor{padding:1rem;min-width:0}
.queue h2,.room h2,.editor h2{margin:0 0 .25rem;font-size:1.25rem;color:#193f2f;overflow-wrap:anywhere}
.rooms{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:1rem;align-items:start}
.room.highlighted,.queue-category.highlighted{outline:3px solid #28764d;outline-offset:2px}
.room header p{margin:.2rem 0;overflow-wrap:anywhere}.room-notes{white-space:pre-wrap}
.people,.beds{list-style:none;padding:0;margin:.7rem 0}
.people li,.bed-space{display:flex;align-items:center;gap:.25rem;padding:.25rem .4rem;border:1px solid #dce7dd;border-radius:.65rem;background:#f7faf6}
.people li+li{margin-top:.35rem}
.beds{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,205px),1fr));gap:.45rem}
.bed-space.free{min-height:3.2rem;color:#365e49}
.person{display:flex;align-items:center;gap:.35rem;flex:1;min-width:0;min-height:2.6rem;padding:.25rem;border:0;border-radius:.35rem;background:#f7faf6;color:#194c36;font-weight:700;text-align:left;overflow-wrap:anywhere}
.person.movable{touch-action:none;cursor:grab}
.note{flex:none;width:2.45rem;height:2.45rem;border:1px solid #b7cfbc;border-radius:.55rem;background:#eaf4eb;color:#20563c;font-size:1.2rem}
.editor{margin:0 0 1rem;max-width:760px}
.editor label{display:grid;gap:.2rem;margin:.55rem 0;font-weight:700}
.editor input,.editor select,.editor textarea{min-height:2.65rem;width:100%;border:1px solid #90ab96;border-radius:.5rem;padding:.45rem;background:white;color:#28372e;font:inherit}
.fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:0 .75rem}
.room .actions,.editor .actions{margin-top:.8rem;gap:.45rem}
.room .button{padding:.35rem .7rem;min-height:2.6rem}
@media(max-width:740px){.lodging-grid{grid-template-columns:1fr}}
</style>
