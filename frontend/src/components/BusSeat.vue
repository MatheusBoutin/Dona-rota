<script setup>
defineProps({ number: { type: Number, required: true }, state: { type: String, default: 'free' }, selected: Boolean, passengerName: { type: String, default: '' }, editing: Boolean, dragTarget: { type: String, default: '' } });
const emit = defineEmits(['choose', 'pointerdown']);
const stateLabels = { free: 'livre', occupied: 'ocupada', reserved: 'reservada', blocked: 'bloqueada' };
</script>
<template>
  <button type="button" class="bus-seat" :class="[state, dragTarget, { selected }]" :data-seat-number="number" :aria-label="`Poltrona ${number}, ${stateLabels[state] || state}${passengerName ? ` por ${passengerName}` : ''}`" :aria-pressed="selected" @click="emit('choose', $event)" @pointerdown="emit('pointerdown', $event)">
    <svg viewBox="0 0 64 88" aria-hidden="true" focusable="false">
      <path class="shell" d="M18 5h28c7 0 11 5 11 12v55c0 7-5 12-12 12H19C12 84 7 79 7 72V17C7 10 11 5 18 5Z" />
      <rect class="back" x="11" y="7" width="42" height="22" rx="9" />
      <rect class="cushion" x="14" y="28" width="36" height="47" rx="9" />
      <path class="seam" d="M19 34h26M19 69h26" />
      <rect class="arm" x="2" y="29" width="10" height="41" rx="5" />
      <rect class="arm" x="52" y="29" width="10" height="41" rx="5" />
      <text x="32" y="56" text-anchor="middle">{{ number }}</text>
    </svg>
  </button>
</template>
<style scoped>
.bus-seat{--shell:#2a694b;--back:#448c65;--cushion:#d6eddd;--arm:#397a55;--ink:#153f2b;display:block;width:100%;height:100%;min-width:0;min-height:76px;padding:0;border:0;background:transparent;cursor:pointer;touch-action:manipulation}.bus-seat svg{display:block;width:100%;height:100%;max-height:86px;filter:drop-shadow(0 2px 2px #24483336)}.shell{fill:var(--shell)}.back{fill:var(--back)}.cushion{fill:var(--cushion);stroke:#fff8;stroke-width:1.5}.arm{fill:var(--arm)}.seam{fill:none;stroke:var(--shell);stroke-opacity:.32;stroke-width:1.5;stroke-linecap:round}text{fill:var(--ink);font:700 20px Arial,sans-serif;dominant-baseline:middle}.occupied{--shell:#9a4f2d;--back:#b46943;--cushion:#f7d9c6;--arm:#a95f3b;--ink:#54240d}.reserved{--shell:#755b9a;--back:#9578b2;--cushion:#eee2f5;--arm:#8265a0;--ink:#403059}.blocked{--shell:#5f6870;--back:#78828a;--cushion:#dfe3e5;--arm:#707980;--ink:#293137}.selected svg{filter:drop-shadow(0 0 4px #1f58bc)}.bus-seat:focus-visible{outline:4px solid #a85615;outline-offset:1px;border-radius:1rem}@media(max-width:560px){.bus-seat{min-height:70px}text{font-size:19px}}
.bus-seat.occupied{cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none}.bus-seat.occupied:active{cursor:grabbing}.bus-seat.drag-valid svg{filter:drop-shadow(0 0 6px #237247)}.bus-seat.drag-invalid svg{filter:drop-shadow(0 0 6px #ad3030)}.bus-seat.drag-valid{outline:4px solid #237247;border-radius:1rem}.bus-seat.drag-invalid{outline:4px solid #ad3030;border-radius:1rem}
</style>
