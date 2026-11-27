<script setup>
import { computed } from 'vue';
import BusSeat from './BusSeat.vue';

const props = defineProps({ items: { type: Array, required: true }, floor: { type: Number, required: true }, bySeat: { type: Map, required: true }, seatStates: { type: Object, default: () => ({}) }, selected: Number, editing: Boolean, singleFloor: Boolean, showHeading: { type: Boolean, default: true }, dragTarget: Number, dragValidity: { type: String, default: '' } });
const emit = defineEmits(['choose', 'seat-pointerdown', 'selectItem']);
const labels = { aisle: 'Corredor', stairs: 'Escada', toilet: 'Toalete', fridge: 'Geladeira', driver: 'Cabine do motorista', driverBed: 'Cama do motorista', luggage: 'Bagageiro', entrance: 'Entrada', empty: 'Área livre' };
const visible = computed(() => props.items.filter(item => item.floor === props.floor));
const width = computed(() => Math.max(5, ...visible.value.map(item => item.x + 1)));
const windowRows = computed(() => [...new Set(visible.value.filter(item => item.type === 'seat').map(item => item.y))]);
const aisle = computed(() => {
  const item = visible.value.find(entry => entry.type === 'aisle');
  if (!item) return null;
  const rows = visible.value.filter(entry => entry.type === 'aisle' && entry.x === item.x).map(entry => entry.y);
  return { item, column: item.x + 1, start: Math.min(...rows) + 1, end: Math.max(...rows) + 2 };
});
function seatState(item) {
  const person = props.bySeat.get(item.number);
  return person ? 'occupied' : props.seatStates[item.number] || 'free';
}
function structureStyle(item) {
  let column = item.x + 1;
  if (['driver', 'driverBed'].includes(item.type)) {
    const occupied = x => visible.value.some(other => other !== item && other.x === x && other.y === item.y);
    if (item.x + 1 < width.value && !occupied(item.x + 1)) return { gridColumn: `${column} / span 2`, gridRow: item.y + 1 };
    if (item.x > 0 && !occupied(item.x - 1)) return { gridColumn: `${item.x} / span 2`, gridRow: item.y + 1 };
  }
  return { gridColumn: column, gridRow: item.y + 1 };
}
</script>

<template>
  <section class="floor" :aria-label="`Piso ${floor + 1}`">
    <h2 v-if="showHeading">{{ singleFloor ? 'Mapa do ônibus' : floor === 0 ? 'Piso inferior' : 'Piso superior' }}</h2>
    <div class="vehicle" :class="{ 'single-floor': singleFloor }" :style="{ '--columns': width }">
      <div class="windshield" aria-hidden="true"></div>
      <template v-for="row in windowRows" :key="`window-${row}`"><span class="side-window left-window" :style="{ gridRow: row + 1 }" aria-hidden="true"></span><span class="side-window right-window" :style="{ gridRow: row + 1 }" aria-hidden="true"></span></template>
      <button v-if="aisle && editing" type="button" class="aisle" :style="{ gridColumn: aisle.column, gridRow: `${aisle.start} / ${aisle.end}` }" aria-label="Editar corredor" @click="emit('selectItem', aisle.item)"><span>Corredor</span></button>
      <div v-else-if="aisle" class="aisle" :style="{ gridColumn: aisle.column, gridRow: `${aisle.start} / ${aisle.end}` }" aria-label="Corredor"><span>Corredor</span></div>
      <template v-for="(item, index) in visible.filter(entry => entry.type !== 'aisle')" :key="`${item.type}-${item.x}-${item.y}-${index}`">
        <BusSeat v-if="item.type === 'seat'" class="seat" :style="{ gridColumn: item.x + 1, gridRow: item.y + 1 }" :number="item.number" :state="seatState(item)" :passenger-name="bySeat.get(item.number)?.name || ''" :selected="selected === item.number" :drag-target="dragTarget === item.number ? dragValidity : ''" :editing="editing" @choose="emit('choose', item.number, $event)" @pointerdown="emit('seat-pointerdown', item.number, $event)" />
        <button v-else-if="editing" type="button" class="structure" :class="item.type" :style="structureStyle(item)" @click="emit('selectItem', item)"><svg v-if="item.type === 'driver'" class="wheel" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16" /><circle cx="20" cy="20" r="4" /><path d="M20 24v12M6 14l10 5m18-5-10 5" /></svg>{{ labels[item.type] }}</button>
        <div v-else class="structure" :class="item.type" :style="structureStyle(item)" :aria-label="labels[item.type]"><svg v-if="item.type === 'driver'" class="wheel" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16" /><circle cx="20" cy="20" r="4" /><path d="M20 24v12M6 14l10 5m18-5-10 5" /></svg>{{ labels[item.type] }}</div>
      </template>
    </div>
  </section>
</template>

<style scoped>
.floor{max-width:650px;margin:1.5rem auto}.floor h2{text-align:center}.vehicle{position:relative;display:grid;grid-template-columns:repeat(2,minmax(56px,1fr)) minmax(27px,.4fr) repeat(2,minmax(56px,1fr));grid-auto-columns:minmax(50px,1fr);grid-auto-rows:84px;column-gap:2px;row-gap:3px;padding:51px 22px 22px;border:4px solid #557663;border-radius:48% 48% 2.8rem 2.8rem / 2.8rem 2.8rem 2.8rem 2.8rem;background:#edf4ee;box-shadow:inset 0 0 0 5px #d0e0d2,0 5px 15px #19402c1a;overflow:hidden}.windshield{position:absolute;top:4px;left:11%;width:78%;height:42px;fill:#a5d2cc;stroke:#537d72;stroke-width:2;pointer-events:none}.side-window{z-index:0;align-self:center;width:8px;height:62%;border:1px solid #70a69e;border-radius:3px;background:#b6dcd7;pointer-events:none}.left-window{grid-column:1;justify-self:start;margin-left:-16px}.right-window{grid-column:var(--columns);justify-self:end;margin-right:-16px}.seat,.structure,.aisle{z-index:1;min-width:0}.aisle{display:flex;align-items:center;justify-content:center;min-width:0;border:1px solid #b1c3b5;border-radius:12px;background:#dce8dd;color:#435f4b;font-weight:700;writing-mode:vertical-rl;letter-spacing:.12em}.aisle span{position:sticky;top:6rem}.structure{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.2rem;padding:.2rem;border:1px solid #adc6b5;border-radius:.75rem;background:#dce9df;color:#31523d;font:600 .72rem/1.2 inherit;text-align:center;overflow-wrap:anywhere}.structure.entrance{border:2px dashed #4c8a67;background:#f5faf5}.structure.driver{background:#d2e6d8}.wheel{width:31px;height:31px;fill:none;stroke:#285b3f;stroke-width:3;stroke-linecap:round}button{cursor:pointer}button:focus-visible{outline:4px solid #a85615;outline-offset:2px}@media(max-width:560px){.vehicle{grid-template-columns:repeat(2,minmax(49px,1fr)) 25px repeat(2,minmax(49px,1fr));grid-auto-rows:75px;padding:48px 17px 18px}.left-window{margin-left:-12px}.right-window{margin-right:-12px}.structure{font-size:.64rem}}
.vehicle{max-width:440px;margin:0 auto;grid-template-rows:62px 54px;padding-top:58px;border-radius:3.4rem 3.4rem 2.8rem 2.8rem;background:linear-gradient(to bottom,#dcece0 0 106px,#edf4ee 106px);box-shadow:inset 0 0 0 5px #d0e0d2,0 5px 15px #19402c1a}.windshield{top:9px;left:7%;width:86%;height:39px;border:2px solid #699589;border-radius:54% 54% 15px 15px / 66% 66% 15px 15px;background:linear-gradient(to bottom,#b9ddd7,#94c6bd);box-shadow:inset 0 3px 0 #e9f8f3a8;z-index:0}.structure.driver{border:0;background:transparent;color:#305943;justify-content:flex-start;padding-top:.1rem;font-size:.66rem}.wheel{width:27px;height:27px;stroke:#356b50;stroke-width:2.6}.structure.entrance{border-color:#93b8a0;background:#eaf4ec;color:#4c6e57}
@media(max-width:560px){.vehicle{grid-template-rows:56px 48px;padding-top:55px}.windshield{top:9px;height:36px}}
.vehicle{grid-auto-rows:80px;grid-template-rows:58px 50px}
.vehicle.single-floor{grid-template-rows:58px 16px}
@media(max-width:560px){.vehicle{grid-auto-rows:72px;grid-template-rows:53px 45px}}
@media(max-width:560px){.vehicle.single-floor{grid-template-rows:53px 14px}}
.structure{overflow-wrap:normal;white-space:nowrap;min-width:max-content;padding-inline:.35rem;font-size:.68rem}.structure.driver{font-size:.66rem}
.vehicle,.vehicle.single-floor{grid-template-rows:none;grid-auto-rows:80px}
@media(max-width:560px){.vehicle,.vehicle.single-floor{grid-auto-rows:72px}}
</style>
