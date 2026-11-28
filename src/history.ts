// Cross-gala swimmer history: builds one swimmer's swims from every gala's results,
// and the derived stats the profile page shows. Pure functions, no Firestore.
import type { SwimResult, StartListEntry } from './types'
import { nameKey, type ClubResolver } from './matching'

export type Stroke = 'Freestyle' | 'Backstroke' | 'Breaststroke' | 'Butterfly' | 'IM'
export const STROKES: Stroke[] = ['Freestyle', 'Backstroke', 'Breaststroke', 'Butterfly', 'IM']
export const STROKE_LABEL: Record<Stroke, string> = {
  Freestyle: 'Freestyle', Backstroke: 'Backstroke', Breaststroke: 'Breaststroke', Butterfly: 'Butterfly', IM: 'Individual medley',
}
export type Course = 'SC' | 'LC'

/** "204 Female 12/14 Yrs 50m Breaststrok" → { distance: 50, stroke: 'Breaststroke' }. Relays and unknown strokes → null. */
export function parseEvent(name: string): { distance: number; stroke: Stroke } | null {
  if (/team|relay|squadron|\d\s*x\s*\d/i.test(name)) return null
  const m = name.match(/(\d{2,4})\s*m(?![a-z])/i) // the number right before "m", not age-group numbers
  if (!m) return null
  const rest = name.slice(m.index! + m[0].length)
  const stroke: Stroke | null =
    /free/i.test(rest) ? 'Freestyle'
    : /back/i.test(rest) ? 'Backstroke'
    : /breast/i.test(rest) ? 'Breaststroke'
    : /fly|butter/i.test(rest) ? 'Butterfly'
    : /\bI\.?M\b|medley/i.test(rest) ? 'IM'
    : null
  return stroke ? { distance: parseInt(m[1]), stroke } : null
}

/** "1:02.34" / "28.1" → hundredths. Anything else (DQ, NT, blank) → null. */
export function parseTime(t: string | undefined | null): number | null {
  if (!t) return null
  const m = t.trim().match(/^(?:(\d+):)?(\d+)\.(\d+)$/)
  if (!m) return null
  const h = parseInt(m[1] || '0') * 6000 + parseInt(m[2]) * 100 + parseInt(m[3].padEnd(2, '0').slice(0, 2))
  return h > 0 ? h : null
}

export function fmtTime(h: number): string {
  const m = Math.floor(h / 6000), s = (h % 6000) / 100
  return m ? `${m}:${s.toFixed(2).padStart(5, '0')}` : s.toFixed(2)
}

/** dd/mm/yyyy → yyyy-mm-dd */
export function isoDate(d: string): string {
  const [dd, mm, yy] = d.split('/')
  return `${yy.length === 2 ? '20' + yy : yy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`
}

/** yyyy-mm-dd → "May '26" (avoids "May 26" reading as a day) */
export function monthYear(d: string): string {
  const dt = new Date(d)
  return `${dt.toLocaleDateString('en-GB', { month: 'short' })} '${String(dt.getFullYear()).slice(2)}`
}

/** Round tick values for a time axis, in hundredths. */
export function timeTicks(lo: number, hi: number, max = 6): number[] {
  const steps = [10, 20, 50, 100, 200, 500, 1000, 2000, 3000, 6000, 12000, 30000]
  const step = steps.find(s => (hi - lo) / s <= max - 1) ?? 60000
  const out: number[] = []
  for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) out.push(t)
  return out
}

export function galaNameFromId(id: string): string {
  return id.replace(/-\d{4}$/, '').split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
}

export interface GalaInfo { id: string; name: string; date: string; course: Course }

/** Everything loaded for one gala. */
export interface GalaData {
  gala: GalaInfo
  results: Record<string, SwimResult[]>
  startLists: Record<string, StartListEntry[]>
}

export interface Swim {
  gala: GalaInfo
  eventId: string
  eventKey: string
  distance: number
  stroke: Stroke
  course: Course
  /** hundredths; null when disqualified */
  time: number | null
  dq: boolean
  seed: number | null
  place: number | null
  split50: number | null
  /** cumulative hundredths at every 50 incl. the finish (LENEX galas only) */
  splits: number[] | null
  /** registration number (LENEX galas only) */
  swimmerId: string | null
  age: number | null
  club: string
}

export interface EventHistory {
  key: string
  distance: number
  stroke: Stroke
  course: Course
  /** "50m", or "50m LC" for long course */
  label: string
  swims: Swim[]
}

export interface SwimmerCandidate { clubKey: string; club: string; swims: number }

export interface SwimmerHistory {
  displayName: string
  club: string
  clubKey: string
  age: number | null
  clubSpellings: string[]
  events: EventHistory[]
  galas: GalaInfo[]
  /** Ages that don't line up between galas: probably two different swimmers merged. */
  ageWarnings: string[]
  /** Distinct registration numbers seen; more than one means two swimmers share the name. */
  swimmerIds: string[]
}

const isRelayName = (n: string) => /^[A-Z0-9]+_[A-Z0-9]+_[MFX]$/.test(n)

/** Every distinct swimmer (by club) with this name across all galas. */
export function findCandidates(data: GalaData[], name: string, clubs: ClubResolver): SwimmerCandidate[] {
  const target = nameKey(name)
  const byClub = new Map<string, SwimmerCandidate>()
  for (const g of data) for (const rows of Object.values(g.results)) for (const r of rows) {
    if (nameKey(r.name) !== target || !parseEvent(r.event_name)) continue
    const k = clubs.key(r.club)
    const c = byClub.get(k) ?? { clubKey: k, club: clubs.display(r.club), swims: 0 }
    c.swims++
    byClub.set(k, c)
  }
  return [...byClub.values()].sort((a, b) => b.swims - a.swims)
}

/**
 * Build one swimmer's history. If `clubKey` is given only rows from that club count;
 * otherwise every row with the name counts (callers check findCandidates first).
 */
export function buildHistory(data: GalaData[], name: string, clubs: ClubResolver, clubKey?: string): SwimmerHistory | null {
  const target = nameKey(name)
  const matches = (rowName: string, club: string) =>
    nameKey(rowName) === target && !isRelayName(rowName) && (!clubKey || clubs.key(club) === clubKey)

  const swims: Swim[] = []
  const spellings = new Set<string>()
  let displayName = '', club = '', latestDate = ''

  for (const g of data) {
    // seeds for this swimmer at this gala, by event id
    const seeds = new Map<string, number | null>()
    for (const [eventId, rows] of Object.entries(g.startLists)) {
      const e = rows.find(r => matches(r.name, r.club))
      if (e) seeds.set(eventId, parseTime(e.seed_time))
    }
    for (const [eventId, rows] of Object.entries(g.results)) {
      // LENEX lists one swim once per age group it ranks in: collapse to one row per event
      const mine = rows.filter(r => matches(r.name, r.club))
      if (!mine.length) continue
      const ev = parseEvent(mine[0].event_name)
      if (!ev) continue
      const r = mine[0]
      const status = (r.time ?? '').replace(/[^A-Z0-9:.]/gi, '').toUpperCase()
      if (/^(DNA|DNC|DNS|NS|WD|WDR|SICK)$/.test(status) || !status) continue
      const dq = /^DQ|DSQ|DNF/.test(status)
      const time = dq ? null : parseTime(r.time)
      if (!dq && time === null) continue
      const places = mine.map(x => parseInt(x.place)).filter(n => n > 0)
      swims.push({
        gala: g.gala, eventId, distance: ev.distance, stroke: ev.stroke, course: g.gala.course,
        eventKey: `${ev.distance}-${ev.stroke}-${g.gala.course}`,
        time, dq, seed: seeds.get(eventId) ?? null,
        place: places.length ? Math.min(...places) : null,
        split50: parseTime(r.split_50),
        splits: r.splits?.length && r.splits.every(t => parseTime(t) !== null) ? r.splits.map(t => parseTime(t)!) : null,
        swimmerId: r.swimmer_id || null,
        age: parseInt(r.age) || null,
        club: r.club,
      })
      if (r.club) spellings.add(r.club)
      if (g.gala.date >= latestDate) { latestDate = g.gala.date; displayName = r.name; club = r.club }
    }
  }
  if (!swims.length) return null

  swims.sort((a, b) => a.gala.date.localeCompare(b.gala.date) || a.distance - b.distance)

  const events = new Map<string, EventHistory>()
  for (const s of swims) {
    if (!events.has(s.eventKey)) events.set(s.eventKey, {
      key: s.eventKey, distance: s.distance, stroke: s.stroke, course: s.course,
      label: `${s.distance}m${s.course === 'LC' ? ' LC' : ''}`, swims: [],
    })
    events.get(s.eventKey)!.swims.push(s)
  }
  const ordered = [...events.values()].sort((a, b) =>
    STROKES.indexOf(a.stroke) - STROKES.indexOf(b.stroke) || a.course.localeCompare(b.course) || a.distance - b.distance)

  const galas = [...new Map(swims.map(s => [s.gala.id, s.gala])).values()]

  // age sanity check: never goes down, rises by at most (years apart + 1)
  const ageWarnings: string[] = []
  const agesByGala = galas.map(g => ({ g, age: swims.find(s => s.gala === g && s.age)?.age ?? null })).filter(a => a.age !== null)
  for (let i = 1; i < agesByGala.length; i++) {
    const a = agesByGala[i - 1], b = agesByGala[i]
    const years = (Date.parse(b.g.date) - Date.parse(a.g.date)) / (365.25 * 86_400_000)
    if (b.age! < a.age! || b.age! - a.age! > Math.ceil(years) + 1)
      ageWarnings.push(`Age ${a.age} at ${a.g.name} but ${b.age} at ${b.g.name}`)
  }

  return {
    displayName, club: clubs.display(club), clubKey: clubKey ?? clubs.key(club),
    age: agesByGala.at(-1)?.age ?? null,
    clubSpellings: [...spellings].sort(), events: ordered, galas, ageWarnings,
    swimmerIds: [...new Set(swims.map(s => s.swimmerId).filter((x): x is string => !!x))],
  }
}

// ── derived stats ────────────────────────────────────────────────────────────

const MONTH = 30.44
const daysBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000

export const validSwims = (ev: EventHistory) => ev.swims.filter(s => !s.dq && s.time !== null)

export function bestOf(ev: EventHistory): Swim | null {
  return validSwims(ev).reduce<Swim | null>((b, s) => (!b || s.time! < b.time! ? s : b), null)
}

/** Faster than every earlier valid swim in the event (a first-ever swim is not a "new best"). */
export function isNewBest(ev: EventHistory, s: Swim): boolean {
  if (s.dq || s.time === null) return false
  const prev = validSwims(ev).filter(x => x.gala.date < s.gala.date)
  return prev.length > 0 && prev.every(x => s.time! < x.time!)
}

/** A seed faster than any swim we hold: the faster time came from a gala we don't track. */
export function untrackedSeed(ev: EventHistory): Swim | null {
  const b = bestOf(ev)
  if (!b) return null
  return [...ev.swims].reverse().find(s => s.seed !== null && s.seed < b.time!) ?? null
}

export interface CurvePoint { swim: Swim; days: number; pct: number }

/** % faster than the first recorded swim, against days since it. */
export function improvementCurve(ev: EventHistory): CurvePoint[] {
  const v = validSwims(ev)
  if (!v.length) return []
  const first = v[0]
  return v.map(s => ({ swim: s, days: daysBetween(first.gala.date, s.gala.date), pct: (first.time! - s.time!) / first.time! * 100 }))
}

export interface Gap { from: CurvePoint; to: CurvePoint; months: number; ratePerMonth: number }

export function gaps(curve: CurvePoint[]): Gap[] {
  return curve.slice(1).map((to, i) => {
    const from = curve[i], months = Math.max((to.days - from.days) / MONTH, 1 / MONTH)
    return { from, to, months, ratePerMonth: (to.pct - from.pct) / months }
  })
}

/** Least-squares slope through the first swim, in % per day. */
export function steadySlope(curve: CurvePoint[]): number {
  const den = curve.reduce((a, q) => a + q.days * q.days, 0)
  return den ? curve.reduce((a, q) => a + q.days * q.pct, 0) / den : 0
}

export type TrendKind = 'up' | 'down' | 'flat'
export interface Trend { steadyPerMonth: number; latestPerMonth: number | null; kind: TrendKind | null }

/** Gaps shorter than this are too short for a per-month rate (galas a few days apart). */
export const MIN_RATE_DAYS = 28

/**
 * Needs 3 swims spanning at least MIN_RATE_DAYS. "Latest" is the rate over the most recent
 * stretch of at least MIN_RATE_DAYS, compared with the rate before that stretch.
 */
export function trendOf(curve: CurvePoint[]): Trend | null {
  if (curve.length < 3) return null
  const end = curve[curve.length - 1]
  if (end.days < MIN_RATE_DAYS) return null
  const steadyPerMonth = steadySlope(curve) * MONTH
  // latest swim at least MIN_RATE_DAYS before the last one
  const anchor = [...curve].reverse().find(q => q.days <= end.days - MIN_RATE_DAYS)!
  const latestPerMonth = (end.pct - anchor.pct) / ((end.days - anchor.days) / MONTH)
  if (anchor.days < MIN_RATE_DAYS) return { steadyPerMonth, latestPerMonth, kind: null }
  const earlyRate = anchor.pct / (anchor.days / MONTH)
  const tol = Math.max(Math.abs(earlyRate) * 0.25, 0.05)
  const kind: TrendKind = latestPerMonth > earlyRate + tol ? 'up' : latestPerMonth < earlyRate - tol ? 'down' : 'flat'
  return { steadyPerMonth, latestPerMonth, kind }
}

/** Padded [start, end] in ms for a set of yyyy-mm-dd dates, so dots sit off the chart edges. */
export function dateDomain(dates: string[]): [number, number] {
  const ms = dates.map(d => Date.parse(d))
  const lo = Math.min(...ms), hi = Math.max(...ms)
  if (!ms.length) return [0, 1]
  const pad = Math.max((hi - lo) * 0.06, 3 * 86_400_000)
  return [lo - pad, hi + pad]
}

/** Label ticks along a date axis, dropping any that would overlap the previous one. */
export function spacedTicks<T extends { x: number; label: string }>(ticks: T[], minGap = 58): T[] {
  const out: T[] = []
  for (const t of ticks) {
    const prev = out[out.length - 1]
    if (prev && (prev.label === t.label || t.x - prev.x < minGap)) continue
    out.push(t)
  }
  return out
}

export interface Pacing {
  first: number
  laterAvg: number
  /** Time for each 50, first included. Real when `estimated` is false; otherwise later 50s are the average. */
  lapTimes: number[]
  estimated: boolean
}

/** First 50 vs the later 50s. Uses every split when we have them (LENEX), else only the first 50. */
export function pacing(s: Swim): Pacing | null {
  if (s.dq || s.time === null || s.distance < 100 || s.distance % 50) return null
  const n = s.distance / 50
  const cum = s.splits
  if (cum && cum.length === n && cum.every((t, i) => i === 0 || t > cum[i - 1])) {
    const lapTimes = cum.map((t, i) => t - (i ? cum[i - 1] : 0))
    const rest = lapTimes.slice(1)
    return { first: lapTimes[0], laterAvg: Math.round(rest.reduce((a, b) => a + b, 0) / rest.length), lapTimes, estimated: false }
  }
  if (s.split50 === null || s.split50 >= s.time) return null
  const laterAvg = Math.round((s.time - s.split50) / (n - 1))
  return { first: s.split50, laterAvg, lapTimes: [s.split50, ...Array(n - 1).fill(laterAvg)], estimated: n > 2 }
}
