// A starred swimmer's history: one doc (swimmer_history/{followKey}) holding only their rows
// from each gala, kept up to date by the scraper. Built on first open by ensureSwimmerHistory.
import { computed, ref, watch, type Ref } from 'vue'
import { useDocument } from 'vuefire'
import { doc } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { db, functions } from '../firebase'
import { makeClubResolver, type ClubAliases } from '../matching'
import { galaNameFromId, isoDate, type Course, type GalaData } from '../history'
import type { StartListEntry, SwimResult } from '../types'

interface HistRow {
  event_id: string; event_name: string; name: string; age: string; club: string; time: string; place: string; split_50: string
  swimmer_id?: string; club_code?: string; splits?: string[]
}
interface HistEntry { event_id: string; event_name: string; name: string; club: string; seed_time: string; swimmer_id?: string; club_code?: string }
interface HistoryDoc { galas: Record<string, { title: string; results: HistRow[]; entries: HistEntry[] }> }
interface GalaConfig { gala_id: string; race_dates: string[]; course?: Course }

const ensure = httpsCallable<{ key: string }, { ok: boolean }>(functions, 'ensureSwimmerHistory', { timeout: 130_000 })

/** `key` is the follow key (usePrefs.swimmerKey); pass null when the user doesn't follow the swimmer. */
export function useSwimmerHistory(key: Ref<string | null>) {
  const histDoc = useDocument<HistoryDoc>(computed(() => (key.value ? doc(db, 'swimmer_history', key.value) : null)))
  const config = useDocument<{ galas: GalaConfig[] }>(doc(db, 'config', 'scraper'))
  const aliases = useDocument<{ aliases: ClubAliases }>(doc(db, 'config', 'club_aliases'))

  const building = ref(false)
  const error = ref('')
  const asked = new Set<string>()

  // No doc yet: ask the server to build it once (the live listener picks it up)
  watch([key, histDoc, histDoc.pending], async () => {
    const k = key.value
    if (!k || histDoc.pending.value || histDoc.value || asked.has(k)) return
    asked.add(k)
    building.value = true
    error.value = ''
    try { await ensure({ key: k }) } catch (e: any) { error.value = e?.message ?? String(e) } finally { building.value = false }
  }, { immediate: true })

  /** The doc reshaped as per-gala data for history.ts; galas no longer in config are dropped. */
  const data = computed<GalaData[]>(() => {
    const galas = histDoc.value?.galas ?? {}
    const cfg = new Map((config.value?.galas ?? []).map(g => [g.gala_id, g]))
    const out: GalaData[] = []
    for (const [id, slice] of Object.entries(galas)) {
      const g = cfg.get(id)
      if (!g?.race_dates?.length) continue
      const results: Record<string, SwimResult[]> = {}
      for (const r of slice.results) (results[r.event_id] ??= []).push({ ...r, age_group: '', wa_points: '', timestamp: '' })
      const startLists: Record<string, StartListEntry[]> = {}
      for (const e of slice.entries) (startLists[e.event_id] ??= []).push({ ...e, heat: '', lane: '', age: '', timestamp: '' })
      out.push({
        gala: { id, name: slice.title || galaNameFromId(id), date: [...g.race_dates].map(isoDate).sort()[0], course: g.course === 'LC' ? 'LC' : 'SC' },
        results, startLists,
      })
    }
    return out.sort((a, b) => a.gala.date.localeCompare(b.gala.date))
  })

  const clubs = computed(() => {
    const names = new Set<string>()
    const codes: [string, string][] = []
    for (const g of data.value) {
      for (const rows of [...Object.values(g.results), ...Object.values(g.startLists)]) for (const r of rows) {
        if (r.club) names.add(r.club)
        if (r.club && r.club_code) codes.push([r.club_code, r.club])
      }
    }
    return makeClubResolver(names, aliases.value?.aliases ?? {}, codes)
  })

  const loading = computed(() => !!key.value && (histDoc.pending.value || (!histDoc.value && building.value)))
  return { data, clubs, loading, building, error }
}
