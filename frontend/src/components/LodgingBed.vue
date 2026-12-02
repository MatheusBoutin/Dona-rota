<script setup>
defineProps({ occupied: Boolean });
</script>

<template>
  <svg viewBox="0 0 56 48" fill="none" aria-hidden="true" class="bed" :class="{ occupied }">
    <rect x="7" y="4" width="42" height="39" rx="6" class="frame" />
    <rect x="12" y="9" width="32" height="11" rx="4" class="pillow" />
    <path d="M7 25a5 5 0 0 1 5-5h32a5 5 0 0 1 5 5v12H7z" class="blanket" />
    <path d="M8 43v3m40-3v3M10 31h36" />
  </svg>
</template>

<style scoped>
.bed{width:3rem;height:2.6rem;flex:none;color:#40715a;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.frame{fill:#edf6ed}.pillow{fill:#fff}.blanket{fill:#c9e7d0}
.occupied{color:#875135}.occupied .frame{fill:#fff3e9}.occupied .blanket{fill:#f4d1b9}
</style>
