import { ref, computed, watch } from 'vue'
import { doc, onSnapshot, setDoc, arrayUnion, arrayRemove, serverTimestamp, type Unsubscribe } from 'firebase/firestore'
import { db } from '../firebase'
import { useAuth } from './useAuth'

export interface UserPrefs { club: string; swimmers: string[] }

// Module-level singleton: one listener on users/{uid} for the whole app
const prefs = ref<UserPrefs>({ club: '', swimmers: [] })
const loaded = ref(false)
/** Session-only: the user dismissed the "My swimmers" view to browse everyone. Shared so the top bar can reset it. */
export const showAllSwimmers = ref(false)
let stop: Unsubscribe | null = null
let started = false

/** Swimmer keys are the upper-cased name, matching the keys of the app's swimmer map. */
export const swimmerKey = (name: string) => name.trim().toUpperCase()

function start() {
  if (started) return
  started = true
  const { user } = useAuth()
  watch(() => user.value?.uid, uid => {
    stop?.(); stop = null
    prefs.value = { club: '', swimmers: [] }
    loaded.value = !uid
    if (!uid) return
    stop = onSnapshot(doc(db, 'users', uid), snap => {
      const d = snap.data() ?? {}
      prefs.value = { club: d.club ?? '', swimmers: Array.isArray(d.swimmers) ? d.swimmers : [] }
      loaded.value = true
    }, err => { console.error('Failed to load preferences', err); loaded.value = true })
  }, { immediate: true })
}

export function usePrefs() {
  start()
  const { user } = useAuth()
  const ref_ = () => (user.value ? doc(db, 'users', user.value.uid) : null)

  async function write(data: Record<string, unknown>) {
    const r = ref_()
    if (!r) return
    await setDoc(r, { ...data, updated_at: serverTimestamp() }, { merge: true })
  }

  const following = computed(() => new Set(prefs.value.swimmers))
  const isFollowing = (name: string) => following.value.has(swimmerKey(name))
  const followSwimmer = (name: string) => write({ swimmers: arrayUnion(swimmerKey(name)) })
  const unfollowSwimmer = (name: string) => write({ swimmers: arrayRemove(swimmerKey(name)) })

  return {
    prefs,
    loaded,
    signedIn: computed(() => !!user.value),
    hasPrefs: computed(() => !!prefs.value.club || prefs.value.swimmers.length > 0),
    isFollowing,
    followSwimmer,
    unfollowSwimmer,
    toggleFollow: (name: string) => (isFollowing(name) ? unfollowSwimmer(name) : followSwimmer(name)),
    setClub: (club: string) => write({ club: club.trim() }),
  }
}
