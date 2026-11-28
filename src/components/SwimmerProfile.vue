<template>
  <div class="container profile">
    <div v-if="!prefsLoaded" class="panel muted">Loading…</div>

    <!-- history is only kept for starred swimmers -->
    <div v-else-if="!following" class="panel">
      <h1 class="name">{{ titleName }}</h1>
      <p class="muted">Star this swimmer to see their times across every gala.</p>
      <button class="follow-btn" @click="followSwimmer(nameParam)">☆ Follow</button>
    </div>

    <div v-else-if="loading" class="panel muted">{{ building ? 'Gathering results from every gala…' : 'Loading…' }}</div>
    <div v-else-if="error" class="panel error">Couldn't load this swimmer's history: {{ error }}</div>

    <!-- several swimmers share this name: pick one -->
    <div v-else-if="needsChoice" class="panel">
      <h1 class="name">{{ titleName }}</h1>
      <p class="muted">More than one swimmer has this name. Which club?</p>
      <ul class="choices">
        <li v-for="c in candidates" :key="c.clubKey">
          <router-link :to="{ name: 'profile', params: { name: nameParam }, query: { club: c.clubKey } }">
            {{ c.club || 'Unknown club' }}</router-link>
          <span class="muted">{{ c.swims }} swims</span>
        </li>
      </ul>
    </div>

    <div v-else-if="!history" class="panel">
      <h1 class="name">{{ titleName }}</h1>
      <p class="muted">No individual results found for this swimmer in the galas we track.</p>
      <router-link to="/">← Back to results</router-link>
    </div>

    <template v-else>
      <header class="head">
        <div>
          <h1 class="name">{{ history.displayName }}</h1>
          <p class="sub">{{ history.club || 'Unknown club' }}<template v-if="history.age"> · age {{ history.age }}</template></p>
        </div>
        <button v-if="signedIn" :class="['follow-btn', { following: isFollowing(history.displayName) }]"
          :aria-pressed="isFollowing(history.displayName)" @click="toggleFollow(history.displayName)">
          {{ isFollowing(history.displayName) ? '★ Following' : '☆ Follow' }}</button>
      </header>

      <div class="tabs" role="tablist" aria-label="Strokes">
        <button v-for="t in tabs" :key="t.id" role="tab" :aria-selected="t.id === activeTab" :aria-label="t.label"
          :title="t.label" :tabindex="t.id === activeTab ? 0 : -1" @click="setTab(t.id)" @keydown="onTabKey($event, t.id)">
          <StrokeIcon :stroke="t.icon" />
        </button>
      </div>

      <!-- one stroke -->
      <section v-for="st in strokes" v-show="activeTab === st.id" :key="st.id" class="stroke" role="tabpanel">
        <h2><StrokeIcon :stroke="st.stroke" class="h-icon" />{{ STROKE_LABEL[st.stroke] }}</h2>
        <div class="chips">
          <span v-if="st.newBests" class="chip chip--gold">★ {{ st.newBests }} new best{{ st.newBests > 1 ? 's' : '' }}</span>
          <span v-if="st.avgRate !== null" class="chip" title="Average steady rate">↗ {{ st.avgRate.toFixed(1) }}%/mo</span>
          <span class="chip">{{ st.events.map(e => e.ev.label).join(' · ') }}</span>
        </div>

        <div class="list">
          <template v-for="row in st.events" :key="row.ev.key">
            <button class="row" :aria-expanded="open === row.ev.key" @click="open = open === row.ev.key ? null : row.ev.key">
              <span class="sw" :style="{ background: row.color }" />
              <span class="ev">{{ row.ev.label }}<small>{{ row.ev.swims.length }} swim{{ row.ev.swims.length > 1 ? 's' : '' }}</small></span>
              <span class="best">
                <template v-if="row.best">
                  <span class="t">{{ fmtTime(row.best.time!) }}</span><span v-if="row.isNew" class="badge">New</span>
                  <small>{{ monthYear(row.best.gala.date) }}</small>
                </template>
                <span v-else class="t">DQ</span>
              </span>
              <span class="latest">
                <span class="t">{{ row.latest.dq ? 'DQ' : fmtTime(row.latest.time!) }}</span><small>latest</small>
              </span>
              <svg class="spark" viewBox="0 0 72 26" preserveAspectRatio="none" aria-hidden="true">
                <polyline v-if="row.spark.points" :points="row.spark.points" fill="none" :stroke="row.color" stroke-width="1.8" vector-effect="non-scaling-stroke" />
                <circle v-if="row.spark.last" :cx="row.spark.last[0]" :cy="row.spark.last[1]" r="2.6" :fill="row.isBestLatest ? '#ffc107' : row.color" />
              </svg>
            </button>
            <div v-if="open === row.ev.key" class="detail">
              <ProgressionChart :ev="row.ev" />
              <div class="key">
                <span><i class="k-swim" />swim</span><span><i class="k-best" />best</span>
                <span><i class="k-seed" />seed</span><span><i class="k-line" />best so far</span>
                <span v-if="row.ev.swims.some(s => s.dq)" class="k-dq">✕ DQ</span>
              </div>
              <p v-if="row.untracked" class="hint">
                Seed <b class="t">{{ fmtTime(row.untracked.seed!) }}</b> is faster than any swim we hold, so it's probably from an untracked gala.
              </p>
              <div v-if="row.gaps.length" class="gaps">
                <div v-for="(g, i) in row.gaps" :key="i"
                  :class="['gap', { hi: g === row.gapHi, lo: g === row.gapLo }]">
                  <template v-if="g.to.days - g.from.days >= MIN_RATE_DAYS">
                    {{ monthYear(g.from.swim.gala.date) }} → {{ monthYear(g.to.swim.gala.date) }}
                    <b class="t">{{ signed(g.ratePerMonth) }}%/mo</b>
                  </template>
                  <template v-else>
                    {{ Math.round(g.to.days - g.from.days) }} days apart
                    <b class="t">{{ signed(g.to.pct - g.from.pct) }}%</b>
                  </template>
                  {{ fmtTime(g.from.swim.time!) }} → {{ fmtTime(g.to.swim.time!) }}
                </div>
              </div>
            </div>
          </template>
        </div>

        <template v-if="st.events.some(r => r.curveLen >= 2)">
          <h3>Improvement</h3>
          <div class="panel tight">
            <ImprovementChart :events="st.events.map(r => ({ ev: r.ev, color: r.color }))"
              :p-min="pRange.min" :p-max="pRange.max" />
            <p v-if="!st.events.some(r => r.trend)" class="muted note">Trends need 3 swims in an event, at least a month apart.</p>
            <div v-else class="scroll">
              <table>
                <thead><tr><th></th><th class="n" title="Steady rate fitted to all swims">Steady</th>
                  <th class="n" title="Rate since the previous gala">Latest</th><th class="n">Trend</th></tr></thead>
                <tbody>
                  <tr v-for="r in st.events.filter(e => e.trend)" :key="r.ev.key">
                    <td><span class="sw inline" :style="{ background: r.color }" />{{ r.ev.label }}</td>
                    <td class="n t">{{ r.trend!.steadyPerMonth.toFixed(2) }}%/mo</td>
                    <td class="n t">{{ r.trend!.latestPerMonth === null ? '–' : signed(r.trend!.latestPerMonth) + '%/mo' }}</td>
                    <td class="n">
                      <span v-if="r.trend!.kind" :class="['arrow', r.trend!.kind]" :title="TREND_LABEL[r.trend!.kind]">{{ TREND_ARROW[r.trend!.kind] }}</span>
                      <span v-else class="muted" title="Not enough history before the latest month">–</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </template>

        <template v-if="st.pacing.length">
          <h3>Pacing <small class="muted">first 50 / later 50s</small></h3>
          <div class="pace">
            <div v-for="(p, i) in st.pacing" :key="i" class="prow">
              <span>{{ p.label }}<small>{{ monthYear(p.swim.gala.date) }}</small></span>
              <div class="psplit" :title="p.estimated
                ? `first 50 ${fmtTime(p.first)}, later 50s estimated at ${fmtTime(p.laterAvg)} each`
                : p.lapTimes.map(fmtTime).join(' · ')">
                <span v-for="(lap, n) in p.lapTimes" :key="n" :class="[n ? 'b' : 'a', { est: p.estimated && n }]"
                  :style="{ width: (lap / p.swim.time! * 100) + '%' }" />
              </div>
              <span class="t">{{ fmtTime(p.first) }} / {{ fmtTime(p.laterAvg) }}<sup v-if="p.lapTimes.length > 2">{{ p.estimated ? 'est' : 'avg' }}</sup>
                <small>{{ signed(+((p.laterAvg - p.first) / 100).toFixed(2)) }}</small></span>
            </div>
          </div>
        </template>
      </section>

      <!-- galas -->
      <section v-show="activeTab === 'galas'" class="stroke" role="tabpanel">
        <h2><StrokeIcon stroke="Galas" class="h-icon" />Galas</h2>
        <div class="galas">
          <div v-for="g in galaCards" :key="g.gala.id" class="gala">
            <div>
              <router-link :to="{ name: 'gala-swimmer', params: { galaId: g.gala.id, name: history.displayName } }">{{ g.gala.name }}</router-link>
              <div class="when">{{ longDate(g.gala.date) }}<template v-if="g.gala.course === 'LC'"> · long course</template> · “{{ g.club }}”</div>
            </div>
            <div class="medals">
              <span v-for="(m, i) in g.medals" :key="i" :class="['place', `place-${m}`]">{{ m }}</span>
            </div>
            <div class="chips gala-chips">
              <span class="chip">{{ g.swims }} swims</span>
              <span v-if="g.newBests" class="chip chip--gold">{{ g.newBests }} new best{{ g.newBests > 1 ? 's' : '' }}</span>
              <span v-if="g.seeded" class="chip chip--green">beat seed {{ g.beat }}/{{ g.seeded }}</span>
              <span v-if="g.dq" class="chip chip--red">{{ g.dq }} DQ</span>
            </div>
          </div>
        </div>
      </section>

      <details class="about">
        <summary>ⓘ About this data</summary>
        <ul>
          <li v-for="n in notes" :key="n">{{ n }}</li>
        </ul>
      </details>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import StrokeIcon from './StrokeIcon.vue'
import ProgressionChart from './ProgressionChart.vue'
import ImprovementChart from './ImprovementChart.vue'
import { useSwimmerHistory } from '../composables/useSwimmerHistory'
import { usePrefs, swimmerKey } from '../composables/usePrefs'
import {
  MIN_RATE_DAYS, STROKES, STROKE_LABEL, bestOf, buildHistory, findCandidates, fmtTime, gaps, improvementCurve, isNewBest, monthYear,
  pacing, trendOf, untrackedSeed, validSwims, type EventHistory, type Stroke, type TrendKind,
} from '../history'

const route = useRoute()
const router = useRouter()
const { signedIn, isFollowing, toggleFollow, followSwimmer, loaded: prefsLoaded } = usePrefs()
const nameParamRaw = computed(() => decodeURIComponent(route.params.name as string))
const following = computed(() => isFollowing(nameParamRaw.value))
const { data, clubs, loading, building, error } = useSwimmerHistory(computed(() => (following.value ? swimmerKey(nameParamRaw.value) : null)))

const COLORS = ['#00d9ff', '#a99bff', '#ff9f5a', '#5cd06a']
const TREND_ARROW: Record<TrendKind, string> = { up: '↗', down: '↘', flat: '→' }
const TREND_LABEL: Record<TrendKind, string> = { up: 'Speeding up', down: 'Slowing', flat: 'Roughly linear' }

const nameParam = nameParamRaw
const titleName = computed(() => nameParam.value.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, p, c) => p + c.toUpperCase()))
const candidates = computed(() => findCandidates(data.value, nameParam.value, clubs.value))
const clubQuery = computed(() => (route.query.club as string | undefined) || undefined)
const needsChoice = computed(() => !clubQuery.value && candidates.value.length > 1)
const history = computed(() => {
  if (needsChoice.value) return null
  return buildHistory(data.value, nameParam.value, clubs.value, clubQuery.value ?? candidates.value[0]?.clubKey)
})

// ── formatting ────────────────────────────────────────────────────────────────
const longDate = (d: string) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const signed = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(2)}`

// ── every improvement chart shares one % scale so strokes compare ─────────────
const pRange = computed(() => {
  const ps = (history.value?.events ?? []).flatMap(e => improvementCurve(e).map(q => q.pct))
  return { min: Math.min(0, Math.floor(Math.min(0, ...ps))), max: Math.ceil(Math.max(2, ...ps) / 2) * 2 + 1 }
})

function spark(ev: EventHistory) {
  const v = validSwims(ev)
  if (!v.length) return { points: '', last: null as [number, number] | null }
  const ts = v.map(s => s.time!), lo = Math.min(...ts), hi = Math.max(...ts)
  const x = (i: number) => 4 + i * (64 / Math.max(1, v.length - 1)), y = (t: number) => 3 + (t - lo) / ((hi - lo) || 1) * 20
  return { points: v.length > 1 ? v.map((s, i) => `${x(i)},${y(s.time!)}`).join(' ') : '', last: [x(v.length - 1), y(v.at(-1)!.time!)] as [number, number] }
}

// ── per stroke ────────────────────────────────────────────────────────────────
const strokes = computed(() => {
  const h = history.value
  if (!h) return []
  return STROKES.filter(s => h.events.some(e => e.stroke === s)).map(stroke => {
    const evs = h.events.filter(e => e.stroke === stroke)
    const events = evs.map((ev, i) => {
      const best = bestOf(ev), latest = ev.swims.at(-1)!, curve = improvementCurve(ev), g = gaps(curve)
      // only gaps long enough for a per-month rate are compared for fastest/slowest
      const long = g.filter(x => x.to.days - x.from.days >= MIN_RATE_DAYS), rates = long.map(x => x.ratePerMonth)
      return {
        ev, color: COLORS[i % COLORS.length], best, latest,
        isNew: latest === best && isNewBest(ev, latest), isBestLatest: validSwims(ev).at(-1) === best,
        spark: spark(ev), untracked: untrackedSeed(ev), trend: trendOf(curve), curveLen: curve.length,
        gaps: g,
        gapHi: long.length > 1 ? long.find(x => x.ratePerMonth === Math.max(...rates)) : undefined,
        gapLo: long.length > 1 ? long.find(x => x.ratePerMonth === Math.min(...rates)) : undefined,
      }
    })
    const latestDate = evs.flatMap(e => e.swims.map(s => s.gala.date)).sort().at(-1)
    const newBests = evs.reduce((n, ev) => n + ev.swims.filter(s => s.gala.date === latestDate && isNewBest(ev, s)).length, 0)
    const trends = events.map(e => e.trend).filter(t => t !== null)
    const avgRate = trends.length ? trends.reduce((a, t) => a + t!.steadyPerMonth, 0) / trends.length : null
    const pace = evs.flatMap(ev => ev.swims.map(s => ({ s, p: pacing(s), label: ev.label })))
      .filter(x => x.p).map(x => ({ swim: x.s, label: x.label, ...x.p! }))
    return { stroke, id: stroke.toLowerCase(), events, newBests, avgRate, pacing: pace }
  })
})

// ── tabs (URL hash picks one, e.g. #breaststroke) ─────────────────────────────
const tabs = computed(() => [
  ...strokes.value.map(s => ({ id: s.id, label: STROKE_LABEL[s.stroke], icon: s.stroke as Stroke | 'Galas' })),
  { id: 'galas', label: 'Galas', icon: 'Galas' as const },
])
const activeTab = computed(() => {
  const h = route.hash.slice(1)
  return tabs.value.some(t => t.id === h) ? h : tabs.value[0]?.id
})
function setTab(id: string) { router.replace({ name: 'profile', params: route.params, query: route.query, hash: '#' + id }) }
function onTabKey(e: KeyboardEvent, id: string) {
  const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
  if (!d) return
  const i = tabs.value.findIndex(t => t.id === id)
  setTab(tabs.value[(i + d + tabs.value.length) % tabs.value.length].id)
}

// one event open at a time; switching stroke opens its first event so a chart is showing
const open = ref<string | null>(null)
watch([activeTab, strokes], () => {
  const st = strokes.value.find(s => s.id === activeTab.value)
  // prefer an event with history to show; a single swim makes a lonely chart
  if (st && !st.events.some(e => e.ev.key === open.value))
    open.value = (st.events.find(e => e.curveLen >= 2) ?? st.events[0])?.ev.key ?? null
}, { immediate: true })

// ── galas ─────────────────────────────────────────────────────────────────────
const galaCards = computed(() => {
  const h = history.value
  if (!h) return []
  return [...h.galas].reverse().map(gala => {
    const rows = h.events.flatMap(ev => ev.swims.filter(s => s.gala === gala).map(s => ({ ev, s })))
    const seeded = rows.filter(r => r.s.seed !== null && !r.s.dq)
    return {
      gala, club: rows[0]?.s.club ?? '', swims: rows.length,
      newBests: rows.filter(r => isNewBest(r.ev, r.s)).length,
      seeded: seeded.length, beat: seeded.filter(r => r.s.time! < r.s.seed!).length,
      dq: rows.filter(r => r.s.dq).length,
      medals: rows.map(r => r.s.place).filter((p): p is number => p !== null && p <= 3).sort(),
    }
  })
})

const notes = computed(() => {
  const h = history.value
  if (!h) return []
  const n: string[] = []
  if (h.clubSpellings.length > 1) n.push(`Matched across ${h.clubSpellings.length} club spellings: ${h.clubSpellings.map(c => `“${c}”`).join(', ')}.`)
  const dq = h.events.reduce((a, e) => a + e.swims.filter(s => s.dq).length, 0)
  if (dq) n.push(`${dq} disqualified swim${dq > 1 ? 's are' : ' is'} left out of best times and trends.`)
  n.push(h.galas.some(g => g.course === 'LC') ? 'Long-course swims are kept separate and marked LC.' : 'All galas are short course.')
  n.push("Each swim is dated to its gala's first day.")
  n.push('Improvement is % faster than the first swim we hold in that event. Dashed lines show a steady rate fitted to the swims.')
  n.push('Seeds are entry times from the start list, not confirmed personal bests.')
  for (const w of h.ageWarnings) n.push(`${w}: these may be two different swimmers with the same name.`)
  if (h.swimmerIds.length > 1) n.push(`Results include ${h.swimmerIds.length} different registration numbers: these may be different swimmers with the same name.`)
  if (strokes.value.some(s => s.pacing.some(p => p.estimated))) n.push('Lap times marked “est” are estimated from the first 50 split; galas that publish every split show real laps.')
  return n
})
</script>

<style scoped>
.profile { max-width: 760px; }
.panel { background: rgba(255, 255, 255, 0.05); border-radius: 12px; padding: 20px; margin-bottom: 16px; }
.panel.tight { padding: 12px 14px; }
.muted { color: #888; }
.error { color: #ff6b6b; }
.t { font-family: ui-monospace, Menlo, Monaco, monospace; font-variant-numeric: tabular-nums; white-space: nowrap; }

.head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 8px; }
.name { text-align: left; font-size: clamp(1.9rem, 6vw, 2.6rem); line-height: 1.05; letter-spacing: -0.02em; color: #00d9ff; }
.sub { color: #9aa0b4; margin-top: 6px; }
.follow-btn { background: transparent; color: #aaa; border: 1px solid #444; border-radius: 8px; padding: 6px 12px; cursor: pointer; font-size: 0.85rem; flex-shrink: 0; }
.follow-btn.following { color: #ffc107; border-color: rgba(255, 193, 7, 0.5); }
.choices { list-style: none; margin-top: 12px; }
.choices li { display: flex; justify-content: space-between; padding: 10px 0; border-bottom: 1px solid rgba(255, 255, 255, 0.08); }
.choices a, .gala a { color: #00d9ff; text-decoration: none; font-weight: 600; }

.tabs { position: sticky; top: 0; z-index: 2; display: flex; gap: 4px; border-bottom: 1px solid rgba(255, 255, 255, 0.1);
  background: #18203a; margin: 0 -20px; padding: 8px 20px 0; }
.tabs button { flex: 1 0 52px; display: flex; justify-content: center; align-items: center; min-height: 52px; padding: 6px 8px;
  border: 0; border-bottom: 3px solid transparent; background: none; color: #888; cursor: pointer; font-size: 34px; }
.tabs button:hover { color: #e4e4e4; }
.tabs button[aria-selected=true] { color: #00d9ff; border-bottom-color: #00d9ff; }
.tabs button:focus-visible { outline: 2px solid #00d9ff; outline-offset: -2px; }
.tabs :deep(.stroke-icon) { width: 34px; height: 34px; }

.stroke { margin-top: 22px; }
.stroke h2 { font-size: 1.6rem; display: flex; align-items: center; gap: 8px; }
.h-icon { width: 36px; height: 36px; color: #00d9ff; }
h3 { font-size: 1rem; margin: 22px 0 8px; }
h3 small { font-weight: 400; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0 14px; }
.chip { font-size: 0.85rem; padding: 3px 10px; border-radius: 999px; background: rgba(255, 255, 255, 0.07); }
.chip--gold { background: rgba(255, 193, 7, 0.2); color: #ffc107; }
.chip--green { background: rgba(92, 208, 106, 0.18); color: #5cd06a; }
.chip--red { color: #ff5a6a; }

.list { background: rgba(255, 255, 255, 0.05); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 12px; overflow: hidden; }
.row { display: grid; grid-template-columns: 14px minmax(0, 1.3fr) auto auto 72px; gap: 10px; align-items: center; width: 100%;
  padding: 12px 14px; border: 0; border-top: 1px solid rgba(255, 255, 255, 0.08); background: none; color: inherit; font: inherit;
  text-align: left; cursor: pointer; min-height: 56px; }
.row:first-child { border-top: 0; }
.row:hover { background: rgba(0, 217, 255, 0.06); }
.row[aria-expanded=true] { background: rgba(0, 217, 255, 0.1); }
.sw { width: 10px; height: 10px; border-radius: 50%; }
.sw.inline { display: inline-block; margin-right: 6px; }
.ev { font-weight: 600; }
.ev small, .best small, .latest small { display: block; font-weight: 400; font-size: 0.8rem; color: #888; }
.best { text-align: right; }
.best .t { font-size: 1.1rem; font-weight: 700; }
.latest { text-align: right; color: #9aa0b4; }
.badge { display: inline-block; font-size: 0.72rem; font-weight: 700; padding: 1px 6px; border-radius: 4px; background: rgba(255, 193, 7, 0.22); color: #ffc107; margin-left: 4px; }
.spark { width: 72px; height: 26px; }
.detail { padding: 4px 14px 16px; border-top: 1px solid rgba(255, 255, 255, 0.08); }
.key { display: flex; flex-wrap: wrap; gap: 6px 16px; font-size: 0.8rem; color: #888; margin-top: 8px; }
.key i { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 5px; vertical-align: -1px; }
.k-swim { background: #00d9ff; }
.k-best { background: #ffc107; }
.k-seed { border: 2px solid #9aa0b4; }
.k-line { background: #5cd06a; border-radius: 1px !important; height: 2px !important; width: 14px !important; vertical-align: 3px !important; }
.k-dq { color: #ff5a6a; }
.hint { font-size: 0.85rem; margin-top: 8px; padding: 8px 10px; border-left: 3px solid #ffc107; background: rgba(255, 193, 7, 0.1); border-radius: 0 6px 6px 0; }
.gaps { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.gap { font-size: 0.8rem; color: #888; border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 8px; padding: 6px 9px; }
.gap b { display: block; font-size: 0.95rem; color: #e4e4e4; }
.gap.hi b { color: #5cd06a; }
.gap.lo b { color: #ffc107; }

.scroll { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; font-size: 0.85rem; margin-top: 8px; }
th { text-align: left; font-weight: 600; color: #888; font-size: 0.8rem; padding: 6px 8px; border-bottom: 1px solid rgba(255, 255, 255, 0.1); }
td { padding: 8px; border-bottom: 1px solid rgba(255, 255, 255, 0.08); }
tr:last-child td { border-bottom: 0; }
.n { text-align: right; }
.note { font-size: 0.85rem; margin-top: 8px; }
.arrow { font-size: 1.1rem; font-weight: 700; }
.arrow.up { color: #5cd06a; }
.arrow.down { color: #ffc107; }

.pace { display: grid; gap: 8px; }
.prow { display: grid; grid-template-columns: 110px minmax(0, 1fr) auto; gap: 10px; align-items: center; font-size: 0.85rem; }
.prow small { display: block; color: #888; font-size: 0.8rem; }
.psplit { display: flex; height: 20px; border-radius: 4px; overflow: hidden; }
.psplit span { display: block; height: 100%; }
.psplit .a { background: #00d9ff; }
.psplit .b { background: rgba(0, 217, 255, 0.4); }
.psplit .b + .b { border-left: 2px solid #1c2138; }
.psplit .b.est { background: repeating-linear-gradient(135deg, rgba(0, 217, 255, 0.4) 0 4px, rgba(0, 217, 255, 0.18) 4px 8px); }

.galas { display: grid; gap: 10px; }
.gala { background: rgba(255, 255, 255, 0.05); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 10px; padding: 12px 14px;
  display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 12px; }
.gala .when { font-size: 0.8rem; color: #888; }
.gala-chips { grid-column: 1 / -1; margin: 4px 0 0; }
.medals { display: flex; gap: 4px; align-self: start; }
.place { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; border-radius: 50%; font-size: 0.75rem; font-weight: 700; color: #000; }
.place-1 { background: linear-gradient(135deg, #ffd700, #ffb700); }
.place-2 { background: linear-gradient(135deg, #d4d4d4, #a0a0a0); }
.place-3 { background: linear-gradient(135deg, #cd7f32, #a0522d); color: #fff; }

.about { margin-top: 36px; font-size: 0.85rem; color: #888; }
.about summary { cursor: pointer; min-height: 44px; display: flex; align-items: center; }
.about ul { padding-left: 18px; }
.about li { margin: 4px 0; }

@media (max-width: 560px) {
  .tabs { margin: 0 -20px; }
  .row { grid-template-columns: 10px minmax(0, 1fr) auto 56px; gap: 8px; }
  .latest { display: none; }
  .spark { width: 56px; }
  .prow { grid-template-columns: 84px minmax(0, 1fr) auto; }
}
</style>
