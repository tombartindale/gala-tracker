<template>
  <div>
    <div ref="box" class="fig">
      <svg v-if="width" :width="width" :height="height" role="img" :aria-label="`${ev.label} progression`">
        <g v-for="t in yTicks" :key="'y' + t">
          <line :x1="L" :x2="width - R" :y1="y(t)" :y2="y(t)" class="grid" />
          <text :x="L - 8" :y="y(t) + 4" text-anchor="end">{{ fmtTime(Math.round(t)) }}</text>
        </g>
        <text v-for="t in xTicks" :key="'x' + t.date" :x="t.x" :y="height - 8" text-anchor="middle">{{ t.label }}</text>
        <text :x="L" :y="T - 2" class="small">faster ↑</text>
        <path v-if="bestPath" :d="bestPath" class="best-line" />
        <template v-for="(s, i) in ev.swims" :key="i">
          <circle v-if="s.seed !== null" :cx="x(s.gala.date)" :cy="y(s.seed)" r="5" class="seed" />
          <g class="dot" @click="picked = s">
            <template v-if="s.dq">
              <circle :cx="x(s.gala.date)" :cy="height - B - 10" r="14" fill="transparent" />
              <path :d="cross(x(s.gala.date), height - B - 10)" class="dq" />
            </template>
            <template v-else>
              <circle :cx="x(s.gala.date)" :cy="y(s.time!)" r="14" fill="transparent" />
              <circle :cx="x(s.gala.date)" :cy="y(s.time!)" :r="s === best ? 7 : 5.5" :class="s === best ? 'pt-best' : 'pt'" />
            </template>
          </g>
        </template>
      </svg>
    </div>
    <p class="tip">{{ tip }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useElementSize } from '../composables/useElementSize'
import { bestOf, dateDomain, fmtTime, monthYear, spacedTicks, timeTicks, type EventHistory, type Swim } from '../history'

const props = defineProps<{ ev: EventHistory }>()
const box = ref<HTMLElement | null>(null)
const { width, height } = useElementSize(box)
const L = 54, R = 16, T = 14, B = 30
const picked = ref<Swim | null>(null)

const best = computed(() => bestOf(props.ev))
const range = computed(() => {
  const vals = props.ev.swims.flatMap(s => [s.time, s.seed]).filter((v): v is number => v !== null)
  let lo = Math.min(...vals), hi = Math.max(...vals)
  const pad = (hi - lo) * 0.12 || 50
  return { lo: lo - pad, hi: hi + pad }
})
const dom = computed(() => dateDomain(props.ev.swims.map(s => s.gala.date)))
const d0 = computed(() => dom.value[0])
const d1 = computed(() => dom.value[1])
const x = (d: string) => L + (Date.parse(d) - d0.value) / (d1.value - d0.value) * (width.value - L - R)
const y = (t: number) => T + (t - range.value.lo) / (range.value.hi - range.value.lo) * (height.value - T - B)
const yTicks = computed(() => timeTicks(range.value.lo, range.value.hi))
const xTicks = computed(() => {
  const ds = [...new Set(props.ev.swims.map(s => s.gala.date))]
  return spacedTicks(ds.map(date => ({ date, x: Math.max(L + 24, Math.min(x(date), width.value - R - 24)), label: monthYear(date) })))
})
const bestPath = computed(() => {
  let b: number | null = null, p = ''
  for (const s of props.ev.swims) {
    if (s.dq || s.time === null) continue
    const X = x(s.gala.date)
    if (b === null) { p += `M${X},${y(s.time)}`; b = s.time }
    else { p += `H${X}`; if (s.time < b) { b = s.time; p += `V${y(b)}` } }
  }
  return p ? p + `H${width.value - R}` : ''
})
const cross = (X: number, Y: number) => `M${X - 5},${Y - 5}L${X + 5},${Y + 5}M${X + 5},${Y - 5}L${X - 5},${Y + 5}`

const ord = (n: number) => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th')
const tip = computed(() => {
  const s = picked.value
  if (!s) return 'Tap a dot.'
  const date = new Date(s.gala.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  const seed = s.seed === null ? ' · no seed'
    : s.time !== null ? ` · seed ${fmtTime(s.seed)} (${s.time < s.seed ? '−' : '+'}${fmtTime(Math.abs(s.time - s.seed))})`
    : ` · seed ${fmtTime(s.seed)}`
  return s.dq ? `${s.gala.name}, ${date} · disqualified${seed}`
    : `${s.gala.name}, ${date} · ${fmtTime(s.time!)}${s.place ? ' · ' + ord(s.place) : ''}${seed}`
})
</script>

<style scoped>
.fig { position: relative; height: 230px; }
.fig svg { position: absolute; inset: 0; }
text { font-size: 12px; fill: #9aa0b4; paint-order: stroke; stroke: #1c2138; stroke-width: 4px; }
.small { font-size: 11px; }
.grid { stroke: rgba(255, 255, 255, 0.08); }
.best-line { fill: none; stroke: #5cd06a; stroke-width: 2; opacity: 0.8; }
.seed { fill: none; stroke: #9aa0b4; stroke-width: 1.6; }
.pt { fill: #00d9ff; }
.pt-best { fill: #ffc107; }
.dq { stroke: #ff5a6a; stroke-width: 2.4; }
.dot { cursor: pointer; }
.tip { min-height: 40px; font-size: 0.85rem; margin-top: 6px; padding: 8px 10px; border-radius: 8px; background: rgba(0, 217, 255, 0.08); }
</style>
