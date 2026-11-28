<template>
  <div ref="box" class="fig">
    <svg v-if="width" :width="width" :height="height" role="img" aria-label="Improvement over time">
      <g v-for="p in yTicks" :key="'y' + p">
        <line :x1="L" :x2="width - R" :y1="y(p)" :y2="y(p)" class="grid" />
        <text :x="L - 8" :y="y(p) + 4" text-anchor="end">{{ p }}%</text>
      </g>
      <text v-for="t in xTicks" :key="'x' + t.date" :x="t.x" :y="height - 8" text-anchor="middle">{{ t.label }}</text>
      <g v-for="l in lines" :key="l.key">
        <line v-if="l.steady" :x1="l.steady.x1" :y1="l.steady.y1" :x2="l.steady.x2" :y2="l.steady.y2"
          :stroke="l.color" stroke-width="1.4" stroke-dasharray="5 5" opacity=".7" />
        <polyline :points="l.points" fill="none" :stroke="l.color" stroke-width="2.5" />
        <circle v-for="(pt, i) in l.dots" :key="i" :cx="pt[0]" :cy="pt[1]" r="4" :fill="l.color" />
      </g>
      <g v-for="lb in labels" :key="'l' + lb.key">
        <text :x="lb.x + 8" :y="lb.y + 4" :style="{ fill: lb.color, fontWeight: 600 }">{{ lb.label }}</text>
        <text :x="lb.x + 8" :y="lb.y + 18">{{ lb.pct.toFixed(1) }}%</text>
      </g>
    </svg>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useElementSize } from '../composables/useElementSize'
import { dateDomain, improvementCurve, monthYear, spacedTicks, steadySlope, type EventHistory } from '../history'

const props = defineProps<{
  events: { ev: EventHistory; color: string }[]
  /** shared % scale so strokes can be compared */
  pMin: number; pMax: number
}>()
const box = ref<HTMLElement | null>(null)
const { width, height } = useElementSize(box)
const L = 40, T = 14, B = 30
const R = computed(() => (width.value < 480 ? 56 : 72))

// only events that draw a line set the date range
const dom = computed(() => dateDomain(props.events.filter(e => improvementCurve(e.ev).length >= 2)
  .flatMap(e => e.ev.swims.map(s => s.gala.date))))
const d0 = computed(() => dom.value[0])
const d1 = computed(() => dom.value[1])
const x = (d: string) => L + (Date.parse(d) - d0.value) / (d1.value - d0.value) * (width.value - L - R.value)
const y = (p: number) => T + (props.pMax - p) / (props.pMax - props.pMin) * (height.value - T - B)
const yTicks = computed(() => {
  const step = props.pMax > 20 ? 5 : 2, out: number[] = []
  for (let p = Math.ceil(props.pMin / step) * step; p <= props.pMax; p += step) out.push(p)
  return out
})
const xTicks = computed(() => {
  const ds = [...new Set(lines.value.flatMap(l => props.events.find(e => e.ev.key === l.key)!.ev.swims.map(s => s.gala.date)))].sort()
  return spacedTicks(ds.map(date => ({ date, x: Math.max(L + 24, Math.min(x(date), width.value - R.value - 24)), label: monthYear(date) })))
})

const lines = computed(() => props.events.map(({ ev, color }) => {
  const c = improvementCurve(ev)
  const dots = c.map(q => [x(q.swim.gala.date), y(q.pct)] as [number, number])
  let steady = null
  if (c.length >= 3) {
    const slope = steadySlope(c), first = c[0], last = c[c.length - 1]
    steady = { x1: x(first.swim.gala.date), y1: y(0), x2: x(last.swim.gala.date), y2: y(slope * last.days) }
  }
  return { key: ev.key, color, dots, points: dots.map(d => d.join(',')).join(' '), steady, last: c[c.length - 1], n: c.length }
}).filter(l => l.n >= 2))

// end-of-line labels, nudged apart so they don't overlap
const labels = computed(() => {
  const ls = lines.value.map(l => ({ key: l.key, color: l.color, label: props.events.find(e => e.ev.key === l.key)!.ev.label,
    x: x(l.last.swim.gala.date), y: y(l.last.pct), pct: l.last.pct })).sort((a, b) => a.y - b.y)
  for (let i = 1; i < ls.length; i++) if (ls[i].y - ls[i - 1].y < 28) ls[i].y = ls[i - 1].y + 28
  return ls
})
</script>

<style scoped>
.fig { position: relative; height: 200px; }
.fig svg { position: absolute; inset: 0; }
text { font-size: 12px; fill: #9aa0b4; paint-order: stroke; stroke: #1c2138; stroke-width: 4px; }
.grid { stroke: rgba(255, 255, 255, 0.08); }
</style>
