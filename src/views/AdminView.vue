<template>
  <div class="container admin">
    <header>
      <p class="app-label">Swim Results Tracker</p>
      <h1>Admin</h1>
    </header>

    <div v-if="problems.length" class="alert">
      <strong>Scraper needs attention:</strong>
      <span v-for="p in problems" :key="p.gala_id" class="alert-item">{{ p.gala_id }} — {{ p.label }}</span>
    </div>

    <!-- ── Galas ─────────────────────────────────────────────────────────── -->
    <section class="panel">
      <div class="panel-head">
        <h2>Galas</h2>
        <button class="btn-primary" @click="startAdd">+ Add gala</button>
      </div>

      <div v-if="!galas.length" class="muted">No galas configured.</div>

      <div v-for="g in sortedGalas" :key="g.gala_id" class="gala">
        <div class="gala-main">
          <div class="gala-title">
            <span :class="['badge', `badge--${statusOf(g).kind}`]" :title="statusOf(g).title">{{ statusOf(g).label }}</span>
            <strong>{{ g.gala_id }}</strong>
            <span v-if="isToday(g)" class="today">Today</span>
          </div>
          <a :href="g.base_url" target="_blank" rel="noopener" class="gala-url">{{ g.base_url }}</a>
          <div class="gala-meta">
            <span>📅 {{ g.race_dates.join(', ') || 'no dates' }}</span>
            <span>Format: {{ g.format || 'auto' }}</span>
            <span>Pool: {{ g.course === 'LC' ? 'long course' : 'short course' }}</span>
            <span>Warmup: {{ g.skip_warmup ? 'none' : `${g.warmup_mins ?? 90} min` }}</span>
            <span>Between heats: {{ g.heat_overhead_secs ?? 45 }}s</span>
          </div>

          <div v-if="status[g.gala_id]" class="gala-status">
            <div>
              Last success: <strong>{{ ago(status[g.gala_id].last_success) }}</strong>
              · Last attempt: {{ ago(status[g.gala_id].last_attempt) }}
              <template v-if="status[g.gala_id].trigger">({{ status[g.gala_id].trigger }},
                {{ ((status[g.gala_id].duration_ms ?? 0) / 1000).toFixed(1) }}s)</template>
              <template v-if="status[g.gala_id].format"> · Detected: {{ status[g.gala_id].format }}</template>
            </div>
            <div v-if="status[g.gala_id].counts" class="counts">
              <span>{{ status[g.gala_id].counts!.sessions }} sessions</span>
              <span>{{ status[g.gala_id].counts!.events }} events</span>
              <span>{{ status[g.gala_id].counts!.start_list_events }} start lists ({{ status[g.gala_id].counts!.start_entries }} entries)</span>
              <span>{{ status[g.gala_id].counts!.result_events }} events with results ({{ status[g.gala_id].counts!.results }} results)</span>
            </div>
            <div v-if="!status[g.gala_id].ok && status[g.gala_id].error" class="error">⚠ {{ status[g.gala_id].error }}</div>
          </div>
          <div v-else class="gala-status muted">Never scraped</div>

          <div v-if="scrapeMsg[g.gala_id]" :class="['scrape-msg', { error: scrapeMsg[g.gala_id].error }]">
            {{ scrapeMsg[g.gala_id].text }}
          </div>
        </div>

        <div class="gala-actions">
          <button class="btn-primary" :disabled="scraping[g.gala_id]" @click="scrapeNow(g.gala_id)">
            {{ scraping[g.gala_id] ? 'Scraping…' : 'Scrape now' }}
          </button>
          <router-link class="btn-ghost" :to="{ name: 'gala', params: { galaId: g.gala_id } }">View</router-link>
          <button class="btn-ghost" @click="startEdit(g)">Edit</button>
          <button class="btn-ghost btn-danger" @click="removeGala(g.gala_id)">Remove</button>
        </div>
      </div>
    </section>

    <!-- ── Add / edit form ───────────────────────────────────────────────── -->
    <section v-if="form" ref="formEl" class="panel">
      <h2>{{ editingId ? `Edit ${editingId}` : 'Add gala' }}</h2>
      <form class="form" @submit.prevent="saveGala">
        <label>
          <span>Gala ID</span>
          <input v-model.trim="form.gala_id" :disabled="!!editingId" placeholder="e.g. dage-christmas-cracker-2026" required
            pattern="[a-z0-9]+(-[a-z0-9]+)*" title="Lower-case letters, numbers and hyphens" />
          <small>Used in URLs and shown (title-cased) in the gala nav. Can't be changed later.</small>
        </label>
        <label>
          <span>Results URL</span>
          <input v-model.trim="form.base_url" type="url" placeholder="https://…/liveresults/gala/" required />
          <small>The folder containing the results site (must end with /).</small>
        </label>
        <div class="field">
          <span>Race dates</span>
          <div v-for="(_, i) in form.dates" :key="i" class="date-row">
            <input v-model="form.dates[i]" type="date" required />
            <button type="button" class="btn-ghost" :disabled="form.dates.length === 1" @click="form.dates.splice(i, 1)">✕</button>
          </div>
          <button type="button" class="btn-ghost" @click="form.dates.push(nextDate())">+ Add day</button>
          <small>The scraper only runs automatically on these days.</small>
        </div>
        <label>
          <span>Format</span>
          <select v-model="form.format">
            <option value="">Auto-detect</option>
            <option value="htm">Classic HTML (before.htm)</option>
            <option value="lenex">LENEX XML (swim-results.js)</option>
          </select>
        </label>
        <label>
          <span>Pool length</span>
          <select v-model="form.course">
            <option value="SC">Short course (25m)</option>
            <option value="LC">Long course (50m)</option>
          </select>
          <small>Long-course times are kept separate in swimmer history.</small>
        </label>
        <div class="field">
          <span>Warmup before racing</span>
          <label class="inline"><input v-model="form.skip_warmup" type="checkbox" /> No warmup (session start = first race)</label>
          <label v-if="!form.skip_warmup" class="inline">
            <input v-model.number="form.warmup_mins" type="number" min="0" max="240" class="narrow" /> minutes
          </label>
          <small>Used to estimate heat start times.</small>
        </div>
        <label>
          <span>Time between heats (seconds)</span>
          <input v-model.number="form.heat_overhead_secs" type="number" min="0" max="300" class="narrow" />
          <small>Added to the slowest swim in each heat for getting out, whistles and the start. Raise it if estimates run early.</small>
        </label>
        <p v-if="formError" class="error">{{ formError }}</p>
        <div class="form-actions">
          <button class="btn-primary" type="submit" :disabled="saving">{{ saving ? 'Saving…' : 'Save' }}</button>
          <button class="btn-ghost" type="button" @click="form = null">Cancel</button>
        </div>
      </form>
    </section>

    <!-- ── Club aliases ──────────────────────────────────────────────────── -->
    <section class="panel">
      <h2>Club name aliases</h2>
      <p class="muted">Club spellings that differ between results sites are matched automatically ("Tynemouth", "Tynemouth ASC").
        Add an alias for any the app misses, so swimmers are matched across galas.</p>
      <ul v-if="aliasList.length" class="admin-list">
        <li v-for="[variant, canonical] in aliasList" :key="variant">
          “{{ variant }}” → <strong>{{ canonical }}</strong>
          <button class="btn-ghost btn-danger" @click="removeAlias(variant)">Remove</button>
        </li>
      </ul>
      <form class="row" @submit.prevent="addAlias">
        <input v-model.trim="newAlias.variant" placeholder="Spelling on results, e.g. Tyne'th" required />
        <input v-model.trim="newAlias.canonical" placeholder="Club name, e.g. Tynemouth ASC" required />
        <button class="btn-primary" type="submit">Add alias</button>
      </form>
      <p v-if="aliasError" class="error">{{ aliasError }}</p>
    </section>

    <!-- ── Admins ────────────────────────────────────────────────────────── -->
    <section class="panel">
      <h2>Admins</h2>
      <p class="muted">Google accounts with these emails can open this page.</p>
      <ul class="admin-list">
        <li v-for="e in adminEmails" :key="e">
          {{ e }} <span v-if="e === myEmail" class="muted">(you)</span>
          <button class="btn-ghost btn-danger" :disabled="e === myEmail || adminEmails.length <= 1"
            @click="removeAdmin(e)">Remove</button>
        </li>
      </ul>
      <form class="row" @submit.prevent="addAdmin">
        <input v-model.trim="newAdmin" type="email" placeholder="name@example.com" required />
        <button class="btn-primary" type="submit">Add admin</button>
      </form>
      <p v-if="adminError" class="error">{{ adminError }}</p>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onUnmounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useDocument, useCollection } from 'vuefire'
import { arrayRemove, arrayUnion, collection, doc, runTransaction, updateDoc } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { db, functions } from '../firebase'
import { useAuth } from '../composables/useAuth'

type Format = '' | 'htm' | 'lenex'
interface GalaConfig {
  gala_id: string; base_url: string; race_dates: string[]
  format?: 'htm' | 'lenex'; skip_warmup?: boolean; warmup_mins?: number; heat_overhead_secs?: number
  /** absent = short course */
  course?: 'LC'
  [k: string]: unknown
}
interface ScrapeStatus {
  last_attempt?: string; last_success?: string; ok: boolean; error: string | null
  format?: string; trigger?: string; duration_ms?: number
  counts?: { events: number; sessions: number; result_events: number; results: number; start_list_events: number; start_entries: number }
}

const STALE_MINS = 12 // scheduled run is every 5 min

const router = useRouter()
const { user, isAdmin, authReady } = useAuth()
// Signed out (or removed as admin) while on this page → leave
watch([authReady, isAdmin], () => { if (authReady.value && !isAdmin.value) router.replace({ name: 'home' }) })

const configRef = doc(db, 'config', 'scraper')
const adminsRef = doc(db, 'config', 'admins')
const config = useDocument<{ galas: GalaConfig[] }>(configRef)
const admins = useDocument<{ emails: string[] }>(adminsRef)
const statusCol = useCollection<ScrapeStatus>(collection(db, 'scrape_status'))

const galas = computed(() => config.value?.galas ?? [])
const status = computed<Record<string, ScrapeStatus>>(() =>
  Object.fromEntries(statusCol.value.map(s => [s.id, s as ScrapeStatus])))

// ── dates ────────────────────────────────────────────────────────────────────
const todayUK = () => new Date().toLocaleDateString('en-GB', { timeZone: 'Europe/London' })
const toISO = (d: string) => { const [dd, mm, yy] = d.split('/'); return `${yy.length === 2 ? '20' + yy : yy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}` }
const fromISO = (d: string) => { const [y, m, dd] = d.split('-'); return `${dd}/${m}/${y}` }
const isToday = (g: GalaConfig) => g.race_dates.includes(todayUK())
const lastDate = (g: GalaConfig) => g.race_dates.length ? Math.max(...g.race_dates.map(d => Date.parse(toISO(d)))) : 0

const sortedGalas = computed(() => [...galas.value].sort((a, b) => lastDate(b) - lastDate(a)))

const now = ref(Date.now())
const tick = setInterval(() => { now.value = Date.now() }, 30_000)
onUnmounted(() => clearInterval(tick))

function ago(iso?: string) {
  if (!iso) return 'never'
  const mins = Math.round((now.value - Date.parse(iso)) / 60_000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const hrs = Math.round(mins / 60)
  if (hrs < 48) return `${hrs} h ago`
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

// ── status ───────────────────────────────────────────────────────────────────
type Kind = 'ok' | 'error' | 'stale' | 'idle' | 'never'
function statusOf(g: GalaConfig): { kind: Kind; label: string; title: string } {
  const s = status.value[g.gala_id]
  if (!s) return { kind: 'never', label: 'Never scraped', title: 'No scrape has run for this gala yet' }
  if (!s.ok) return { kind: 'error', label: 'Error', title: s.error ?? 'Last scrape failed' }
  if (isToday(g)) {
    const age = s.last_success ? (now.value - Date.parse(s.last_success)) / 60_000 : Infinity
    if (age > STALE_MINS) return { kind: 'stale', label: 'Stale', title: `No successful scrape for ${Math.round(age)} min — is the scheduled function running?` }
    return { kind: 'ok', label: 'Live', title: 'Scraping on schedule' }
  }
  return { kind: 'idle', label: 'Idle', title: 'Not a race day — the scheduled scraper skips this gala' }
}
const problems = computed(() => galas.value
  .filter(g => isToday(g) && ['error', 'stale', 'never'].includes(statusOf(g).kind))
  .map(g => ({ gala_id: g.gala_id, label: statusOf(g).label })))

// ── scrape now ───────────────────────────────────────────────────────────────
const scrapeGalaNow = httpsCallable<{ gala_id: string }, ScrapeStatus['counts']>(functions, 'scrapeGalaNow', { timeout: 310_000 })
const scraping = reactive<Record<string, boolean>>({})
const scrapeMsg = reactive<Record<string, { text: string; error: boolean }>>({})

async function scrapeNow(galaId: string) {
  scraping[galaId] = true
  delete scrapeMsg[galaId]
  try {
    const { data } = await scrapeGalaNow({ gala_id: galaId })
    scrapeMsg[galaId] = { error: false, text: `Done — ${data?.events ?? 0} events, ${data?.start_entries ?? 0} start entries, ${data?.results ?? 0} results.` }
  } catch (e: any) {
    scrapeMsg[galaId] = { error: true, text: `Scrape failed: ${e?.message ?? e}` }
  } finally {
    scraping[galaId] = false
  }
}

// ── add / edit ───────────────────────────────────────────────────────────────
interface Form { gala_id: string; base_url: string; dates: string[]; format: Format; course: 'SC' | 'LC'; skip_warmup: boolean; warmup_mins: number; heat_overhead_secs: number }
const form = ref<Form | null>(null)
const editingId = ref<string | null>(null)
const formError = ref('')
const saving = ref(false)
const formEl = ref<HTMLElement | null>(null)

function nextDate() {
  const last = form.value?.dates.at(-1)
  const d = last ? new Date(Date.parse(last) + 86_400_000) : new Date()
  return d.toISOString().slice(0, 10)
}

async function openForm(f: Form, id: string | null) {
  form.value = f
  editingId.value = id
  formError.value = ''
  await nextTick()
  formEl.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function startAdd() {
  openForm({ gala_id: '', base_url: '', dates: [new Date().toISOString().slice(0, 10)], format: '', course: 'SC', skip_warmup: false, warmup_mins: 90, heat_overhead_secs: 45 }, null)
}

function startEdit(g: GalaConfig) {
  openForm({
    gala_id: g.gala_id, base_url: g.base_url,
    dates: g.race_dates.length ? g.race_dates.map(toISO) : [new Date().toISOString().slice(0, 10)],
    format: g.format ?? '', course: g.course === 'LC' ? 'LC' : 'SC', skip_warmup: !!g.skip_warmup, warmup_mins: g.warmup_mins ?? 90,
    heat_overhead_secs: g.heat_overhead_secs ?? 45,
  }, g.gala_id)
}

async function saveGala() {
  const f = form.value
  if (!f) return
  formError.value = ''
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(f.gala_id)) { formError.value = 'Gala ID must be lower-case letters, numbers and hyphens'; return }
  let url = f.base_url
  try { new URL(url) } catch { formError.value = 'Results URL is not a valid URL'; return }
  url = url.replace(/(index\.html?|before\.htm)$/i, '')
  if (!url.endsWith('/')) url += '/'
  const dates = [...new Set(f.dates.filter(Boolean))].sort().map(fromISO)
  if (!dates.length) { formError.value = 'Add at least one race date'; return }

  saving.value = true
  try {
    await runTransaction(db, async tx => {
      const snap = await tx.get(configRef)
      const list: GalaConfig[] = [...(snap.data()?.galas ?? [])]
      const idx = list.findIndex(g => g.gala_id === (editingId.value ?? f.gala_id))
      if (!editingId.value && idx !== -1) throw new Error(`A gala with ID "${f.gala_id}" already exists`)
      // Keep any fields this form doesn't know about; drop optional ones that are unset
      const entry: GalaConfig = { ...(idx !== -1 ? list[idx] : {}), gala_id: f.gala_id, base_url: url, race_dates: dates }
      delete entry.format; delete entry.skip_warmup; delete entry.warmup_mins; delete entry.course; delete entry.heat_overhead_secs
      if (f.format) entry.format = f.format
      if (f.course === 'LC') entry.course = 'LC'
      if (f.skip_warmup) entry.skip_warmup = true
      else if (Number.isFinite(f.warmup_mins) && f.warmup_mins !== 90) entry.warmup_mins = f.warmup_mins
      if (Number.isFinite(f.heat_overhead_secs) && f.heat_overhead_secs !== 45) entry.heat_overhead_secs = f.heat_overhead_secs
      if (idx === -1) list.push(entry); else list[idx] = entry
      tx.set(configRef, { galas: list })
    })
    form.value = null
  } catch (e: any) {
    formError.value = e?.message ?? String(e)
  } finally {
    saving.value = false
  }
}

async function removeGala(galaId: string) {
  if (!confirm(`Stop scraping "${galaId}" and remove it from the gala list?\n\nAlready-scraped results are kept in the database.`)) return
  try {
    await runTransaction(db, async tx => {
      const snap = await tx.get(configRef)
      const list: GalaConfig[] = snap.data()?.galas ?? []
      tx.set(configRef, { galas: list.filter(g => g.gala_id !== galaId) })
    })
    if (editingId.value === galaId) form.value = null
  } catch (e: any) {
    alert(`Remove failed: ${e?.message ?? e}`)
  }
}

// ── club aliases ─────────────────────────────────────────────────────────────
const aliasesRef = doc(db, 'config', 'club_aliases')
const aliasesDoc = useDocument<{ aliases: Record<string, string> }>(aliasesRef)
const aliasList = computed(() => Object.entries(aliasesDoc.value?.aliases ?? {}).sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0])))
const newAlias = reactive({ variant: '', canonical: '' })
const aliasError = ref('')

async function writeAliases(change: (a: Record<string, string>) => void) {
  aliasError.value = ''
  try {
    await runTransaction(db, async tx => {
      const snap = await tx.get(aliasesRef)
      const aliases: Record<string, string> = { ...(snap.data()?.aliases ?? {}) }
      change(aliases)
      tx.set(aliasesRef, { aliases })
    })
    return true
  } catch (e: any) {
    aliasError.value = e?.message ?? String(e)
    return false
  }
}
async function addAlias() {
  const { variant, canonical } = newAlias
  if (!variant || !canonical) return
  if (variant.toLowerCase() === canonical.toLowerCase()) { aliasError.value = 'The spelling and the club name are the same'; return }
  if (await writeAliases(a => { a[variant] = canonical })) { newAlias.variant = ''; newAlias.canonical = '' }
}
async function removeAlias(variant: string) {
  await writeAliases(a => { delete a[variant] })
}

// ── admins ───────────────────────────────────────────────────────────────────
const myEmail = computed(() => user.value?.email?.toLowerCase() ?? '')
const adminEmails = computed(() => [...(admins.value?.emails ?? [])].sort())
const newAdmin = ref('')
const adminError = ref('')

async function addAdmin() {
  adminError.value = ''
  const email = newAdmin.value.toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { adminError.value = 'Enter a valid email address'; return }
  try { await updateDoc(adminsRef, { emails: arrayUnion(email) }); newAdmin.value = '' }
  catch (e: any) { adminError.value = e?.message ?? String(e) }
}

async function removeAdmin(email: string) {
  if (!confirm(`Remove admin access for ${email}?`)) return
  adminError.value = ''
  try { await updateDoc(adminsRef, { emails: arrayRemove(email) }) }
  catch (e: any) { adminError.value = e?.message ?? String(e) }
}
</script>

<style scoped>
.admin header { text-align: center; margin-bottom: 24px; }
.panel { background: rgba(255, 255, 255, 0.05); border-radius: 12px; padding: 20px; margin-bottom: 16px; }
.panel h2 { font-size: 1.15rem; color: #00d9ff; margin-bottom: 10px; }
.panel-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
.panel-head h2 { margin: 0; }
.muted { color: #888; font-size: 0.9rem; }
.error { color: #ff6b6b; font-size: 0.9rem; margin-top: 6px; }

.alert { background: rgba(255, 107, 107, 0.12); border: 1px solid rgba(255, 107, 107, 0.4); color: #ffb3b3; border-radius: 10px; padding: 12px 16px; margin-bottom: 16px; display: flex; flex-wrap: wrap; gap: 6px 14px; }

.gala { display: flex; gap: 16px; justify-content: space-between; padding: 14px 0; border-top: 1px solid rgba(255, 255, 255, 0.07); }
.gala-main { min-width: 0; flex: 1; }
.gala-title { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.gala-url { color: #00d9ff; font-size: 0.85rem; word-break: break-all; }
.gala-meta, .counts { display: flex; flex-wrap: wrap; gap: 4px 14px; color: #aaa; font-size: 0.85rem; margin-top: 4px; }
.gala-status { margin-top: 8px; font-size: 0.85rem; color: #ccc; }
.gala-actions { display: flex; flex-direction: column; gap: 6px; align-items: stretch; flex-shrink: 0; }
.today { background: rgba(0, 217, 255, 0.15); color: #00d9ff; border-radius: 4px; padding: 1px 6px; font-size: 0.75rem; }
.scrape-msg { margin-top: 6px; font-size: 0.85rem; color: #7ee787; }
.scrape-msg.error { color: #ff6b6b; }

.badge { border-radius: 4px; padding: 1px 8px; font-size: 0.75rem; font-weight: 600; }
.badge--ok { background: rgba(126, 231, 135, 0.18); color: #7ee787; }
.badge--error { background: rgba(255, 107, 107, 0.2); color: #ff6b6b; }
.badge--stale { background: rgba(255, 193, 7, 0.2); color: #ffc107; }
.badge--idle { background: rgba(255, 255, 255, 0.08); color: #aaa; }
.badge--never { background: rgba(255, 255, 255, 0.08); color: #888; }

.form { display: flex; flex-direction: column; gap: 14px; }
.form label, .field { display: flex; flex-direction: column; gap: 4px; }
.form label > span, .field > span { font-size: 0.85rem; color: #aaa; }
.form small { color: #777; font-size: 0.8rem; }
.form input:not([type=checkbox]), .form select, .row input {
  padding: 9px 12px; font-size: 0.95rem; border-radius: 8px; border: 1px solid #333; background: rgba(0, 0, 0, 0.3); color: #fff;
}
.form input:disabled { opacity: 0.6; }
.form .inline { flex-direction: row; align-items: center; gap: 8px; color: #ddd; font-size: 0.9rem; }
.narrow { width: 90px; }
.date-row { display: flex; gap: 6px; }
.date-row input { flex: 1; max-width: 220px; }
.field > .btn-ghost { align-self: flex-start; }
.form-actions { display: flex; gap: 8px; }

.admin-list { list-style: none; margin-bottom: 12px; }
.admin-list li { display: flex; align-items: center; gap: 8px; padding: 6px 0; border-bottom: 1px solid rgba(255, 255, 255, 0.06); }
.admin-list li button { margin-left: auto; }
.row { display: flex; gap: 8px; flex-wrap: wrap; }
.row input { flex: 1; min-width: 200px; }

.btn-primary { background: #00d9ff; color: #000; border: none; border-radius: 8px; padding: 8px 14px; font-weight: 600; cursor: pointer; font-size: 0.85rem; }
.btn-primary:disabled { opacity: 0.5; cursor: default; }
.btn-ghost { background: transparent; color: #aaa; border: 1px solid #444; border-radius: 8px; padding: 6px 12px; cursor: pointer; font-size: 0.85rem; text-align: center; text-decoration: none; }
.btn-ghost:hover:not(:disabled) { color: #fff; border-color: #888; }
.btn-ghost:disabled { opacity: 0.4; cursor: default; }
.btn-danger:hover:not(:disabled) { color: #ff6b6b; border-color: #ff6b6b; }

@media (max-width: 640px) {
  .gala { flex-direction: column; }
  .gala-actions { flex-direction: row; flex-wrap: wrap; }
}
</style>
