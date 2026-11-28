// Loads every configured gala's results and start lists once per session, for cross-gala
// swimmer history. Reads (galas × events) docs, which is fine for a club's handful of galas;
// if history grows large, have the scraper maintain per-swimmer docs instead.
import { ref, shallowRef } from 'vue'
import { collection, doc, getDoc, getDocs } from 'firebase/firestore'
import { db } from '../firebase'
import { makeClubResolver, type ClubAliases, type ClubResolver } from '../matching'
import { galaNameFromId, isoDate, type GalaData, type Course } from '../history'
import type { SwimResult, StartListEntry } from '../types'

interface GalaConfig { gala_id: string; race_dates: string[]; course?: Course }

const data = shallowRef<GalaData[]>([])
const clubs = shallowRef<ClubResolver>(makeClubResolver([]))
const loading = ref(false)
const error = ref('')
let pending: Promise<void> | null = null

async function loadGala(g: GalaConfig): Promise<GalaData | null> {
  if (!g.race_dates?.length) return null
  const [meta, results, starts] = await Promise.all([
    getDoc(doc(db, 'galas', g.gala_id)),
    getDocs(collection(db, 'galas', g.gala_id, 'results')),
    getDocs(collection(db, 'galas', g.gala_id, 'start_lists')),
  ])
  const r: Record<string, SwimResult[]> = {}
  const s: Record<string, StartListEntry[]> = {}
  results.forEach(d => { r[d.id] = d.data().data ?? [] })
  starts.forEach(d => { s[d.id] = d.data().data ?? [] })
  const first = [...g.race_dates].map(isoDate).sort()[0]
  return {
    gala: { id: g.gala_id, name: meta.data()?.title || galaNameFromId(g.gala_id), date: first, course: g.course === 'LC' ? 'LC' : 'SC' },
    results: r, startLists: s,
  }
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    const [cfg, aliasSnap] = await Promise.all([
      getDoc(doc(db, 'config', 'scraper')),
      getDoc(doc(db, 'config', 'club_aliases')).catch(() => null),
    ])
    const galas: GalaConfig[] = cfg.data()?.galas ?? []
    const aliases: ClubAliases = aliasSnap?.data()?.aliases ?? {}
    const loaded = (await Promise.all(galas.map(g => loadGala(g).catch(e => {
      console.warn(`Could not load gala ${g.gala_id}`, e)
      return null
    })))).filter((g): g is GalaData => !!g)
    loaded.sort((a, b) => a.gala.date.localeCompare(b.gala.date))

    const names = new Set<string>()
    for (const g of loaded) {
      for (const rows of Object.values(g.results)) for (const x of rows) if (x.club) names.add(x.club)
      for (const rows of Object.values(g.startLists)) for (const x of rows) if (x.club) names.add(x.club)
    }
    clubs.value = makeClubResolver(names, aliases)
    data.value = loaded
  } catch (e: any) {
    error.value = e?.message ?? String(e)
    pending = null // allow a retry
  } finally {
    loading.value = false
  }
}

export function useGalaArchive() {
  if (!pending) pending = load()
  return { data, clubs, loading, error, ready: () => pending!, reload: () => (pending = load()) }
}
