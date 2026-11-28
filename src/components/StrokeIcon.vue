<template>
  <svg class="stroke-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <template v-if="stroke === 'Freestyle'">
      <circle cx="6.5" cy="13" r="2" fill="currentColor" stroke="none" />
      <path d="M9 14.2h11.5" /><path d="M9.5 13.2C10.5 7 6 5.5 3 9" />
    </template>
    <template v-else-if="stroke === 'Backstroke'">
      <circle cx="6.5" cy="13" r="2" fill="currentColor" stroke="none" />
      <path d="M9 14.2h11.5" /><path d="M11 13.6 14 4.5" />
      <circle cx="14.2" cy="4" r="1" fill="currentColor" stroke="none" />
    </template>
    <template v-else-if="stroke === 'Breaststroke'">
      <circle cx="6" cy="10" r="2" fill="currentColor" stroke="none" />
      <path d="M8.5 12.2 20.5 15.6" /><path d="M9.5 12.8C6.5 16.5 3.5 15.5 2.8 13" />
    </template>
    <template v-else-if="stroke === 'Butterfly'">
      <circle cx="12" cy="10.5" r="2" fill="currentColor" stroke="none" />
      <path d="M3.5 5.5C6 12 9 13.6 12 13.6S18 12 20.5 5.5" />
    </template>
    <template v-else-if="stroke === 'IM'">
      <path d="M12 4a8 8 0 0 1 8 8" />
      <path d="M20 13.4a8 8 0 0 1-6.6 6.6" opacity=".8" />
      <path d="M10.6 20A8 8 0 0 1 4 13.4" opacity=".6" />
      <path d="M4 12a8 8 0 0 1 6.6-7.9" opacity=".4" />
      <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
    </template>
    <template v-else>
      <path d="M8 3l4 7 4-7" /><circle cx="12" cy="15" r="5" /><path d="M12 13v4" stroke-width="1.8" />
    </template>
    <path v-if="stroke !== 'IM' && stroke !== 'Galas'" stroke-width="1.6" opacity=".55"
      d="M2 19c2 0 2-1.4 4-1.4s2 1.4 4 1.4 2-1.4 4-1.4 2 1.4 4 1.4 2-1.4 4-1.4" />
  </svg>
</template>

<script setup lang="ts">
import type { Stroke } from '../history'
defineProps<{ stroke: Stroke | 'Galas' }>()
</script>

<style scoped>
.stroke-icon { width: 1.2em; height: 1.2em; }
</style>
