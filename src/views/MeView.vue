<template>
  <div class="container me">
    <header>
      <p class="app-label">Swim Results Tracker</p>
      <h1>My swimmers</h1>
    </header>

    <div v-if="!authReady" class="panel muted">Loading…</div>

    <div v-else-if="!user" class="panel">
      <p>Sign in with Google to save your club and the swimmers you follow. The results page will then open on them automatically.</p>
      <button class="btn-primary" @click="signIn">Sign in with Google</button>
    </div>

    <template v-else>
      <section class="panel">
        <h2>Home club</h2>
        <p class="muted">Your club's summary and upcoming races are shown when you open the app.</p>
        <form class="row" @submit.prevent="saveClub">
          <input v-model="clubInput" list="club-options" type="text" placeholder="e.g. Tynemouth ASC" />
          <datalist id="club-options">
            <option v-for="c in clubOptions" :key="c" :value="c" />
          </datalist>
          <button class="btn-primary" type="submit" :disabled="clubInput.trim() === prefs.club">Save</button>
          <button v-if="prefs.club" class="btn-ghost" type="button" @click="clearClub">Clear</button>
        </form>
        <p v-if="prefs.club" class="current">Current: <strong>{{ prefs.club }}</strong></p>
      </section>

      <section class="panel">
        <h2>Followed swimmers <span class="count">{{ prefs.swimmers.length }}</span></h2>
        <p class="muted">Tap <strong>☆ Follow</strong> on any swimmer's card in the results to add them here.</p>
        <ul v-if="prefs.swimmers.length" class="swimmer-list">
          <li v-for="key in sortedSwimmers" :key="key">
            <router-link :to="{ name: 'swimmer', params: { name: titleCase(key) } }">{{ titleCase(key) }}</router-link>
            <button class="btn-ghost" @click="unfollowSwimmer(key)">Remove</button>
          </li>
        </ul>
        <p v-else class="muted empty">You're not following anyone yet.</p>
      </section>

      <p v-if="error" class="error">{{ error }}</p>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch, onMounted } from 'vue'
import { collection, doc, getDoc, getDocs } from 'firebase/firestore'
import { db } from '../firebase'
import { useAuth } from '../composables/useAuth'
import { usePrefs } from '../composables/usePrefs'

const { user, authReady, signIn } = useAuth()
const { prefs, setClub, unfollowSwimmer } = usePrefs()

const clubInput = ref('')
const clubOptions = ref<string[]>([])
const error = ref('')

watch(() => prefs.value.club, c => { clubInput.value = c }, { immediate: true })

const sortedSwimmers = computed(() => {
  const surname = (k: string) => k.trim().split(/\s+/).at(-1) ?? k
  return [...prefs.value.swimmers].sort((a, b) => surname(a).localeCompare(surname(b)))
})

function titleCase(key: string) {
  return key.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, p, c) => p + c.toUpperCase())
}

async function saveClub() {
  error.value = ''
  try { await setClub(clubInput.value) } catch (e: any) { error.value = e?.message ?? String(e) }
}
async function clearClub() {
  clubInput.value = ''
  await saveClub()
}

function parseDate(d: string) {
  const [day, mon, yr] = d.split('/').map(Number)
  return new Date(yr < 100 ? 2000 + yr : yr, mon - 1, day).getTime()
}

// Suggest club names from the most recent gala's start lists
onMounted(async () => {
  try {
    const cfg = await getDoc(doc(db, 'config', 'scraper'))
    const galas: { gala_id: string; race_dates: string[] }[] = cfg.data()?.galas ?? []
    const latest = [...galas]
      .filter(g => g.race_dates?.length && parseDate(g.race_dates[0]) <= Date.now() + 7 * 86_400_000)
      .sort((a, b) => Math.max(...b.race_dates.map(parseDate)) - Math.max(...a.race_dates.map(parseDate)))[0]
    if (!latest) return
    const snap = await getDocs(collection(db, 'galas', latest.gala_id, 'start_lists'))
    const clubs = new Set<string>()
    snap.forEach(d => { for (const e of (d.data().data ?? [])) if (e.club) clubs.add(e.club) })
    clubOptions.value = [...clubs].sort()
  } catch (e) {
    console.warn('Could not load club suggestions', e)
  }
})
</script>

<style scoped>
.me header { text-align: center; margin-bottom: 24px; }
.panel { background: rgba(255, 255, 255, 0.05); border-radius: 12px; padding: 20px; margin-bottom: 16px; }
.panel h2 { font-size: 1.15rem; color: #00d9ff; margin-bottom: 6px; display: flex; align-items: center; gap: 8px; }
.count { background: rgba(0, 217, 255, 0.15); color: #00d9ff; border-radius: 10px; padding: 0 8px; font-size: 0.8rem; }
.muted { color: #888; font-size: 0.9rem; margin-bottom: 12px; }
.empty { margin: 0; }
.row { display: flex; gap: 8px; flex-wrap: wrap; }
.row input { flex: 1; min-width: 200px; padding: 10px 14px; font-size: 1rem; border-radius: 8px; border: 1px solid #333; background: rgba(0, 0, 0, 0.3); color: #fff; }
.current { margin-top: 10px; color: #aaa; font-size: 0.9rem; }
.btn-primary { background: #00d9ff; color: #000; border: none; border-radius: 8px; padding: 10px 18px; font-weight: 600; cursor: pointer; }
.btn-primary:disabled { opacity: 0.4; cursor: default; }
.btn-ghost { background: transparent; color: #aaa; border: 1px solid #444; border-radius: 8px; padding: 6px 12px; cursor: pointer; }
.btn-ghost:hover { color: #fff; border-color: #888; }
.swimmer-list { list-style: none; }
.swimmer-list li { display: flex; justify-content: space-between; align-items: center; padding: 8px 0; border-bottom: 1px solid rgba(255, 255, 255, 0.06); }
.swimmer-list a { color: #e4e4e4; text-decoration: none; }
.swimmer-list a:hover { color: #00d9ff; }
.error { color: #ff6b6b; }
</style>
