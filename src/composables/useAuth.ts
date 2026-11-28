import { ref, computed, readonly } from 'vue'
import {
  GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut as fbSignOut,
  type User,
} from 'firebase/auth'
import { doc, onSnapshot, type Unsubscribe } from 'firebase/firestore'
import { auth, db } from '../firebase'

// Module-level singleton state shared by every component that calls useAuth()
const user = ref<User | null>(null)
const authReady = ref(false)
// null = still checking; true/false once config/admins has been read (or denied)
const adminState = ref<boolean | null>(null)
let stopAdminWatch: Unsubscribe | null = null

let resolveReady: () => void
const readyPromise = new Promise<void>(r => { resolveReady = r })

onAuthStateChanged(auth, u => {
  user.value = u
  stopAdminWatch?.()
  stopAdminWatch = null
  if (!u?.email || !u.emailVerified) {
    adminState.value = false
  } else {
    adminState.value = null
    // config/admins is only readable by admins (see firestore.rules), so a successful read means admin.
    stopAdminWatch = onSnapshot(
      doc(db, 'config', 'admins'),
      snap => {
        const emails: string[] = snap.data()?.emails ?? []
        adminState.value = emails.map(e => e.toLowerCase()).includes(u.email!.toLowerCase())
      },
      () => { adminState.value = false },
    )
  }
  authReady.value = true
  resolveReady()
})

/** Resolves once Firebase has reported the initial auth state and, if signed in, admin status is known. */
export async function waitForAuth(): Promise<void> {
  await readyPromise
  if (adminState.value !== null) return
  await new Promise<void>(resolve => {
    const t = setInterval(() => { if (adminState.value !== null) { clearInterval(t); resolve() } }, 50)
  })
}

export function isAdminNow() { return adminState.value === true }

async function signIn() {
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  try {
    await signInWithPopup(auth, provider)
  } catch (e: any) {
    // Popups are often blocked on mobile / in-app browsers — fall back to a full-page redirect
    if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/cancelled-popup-request'].includes(e?.code)) {
      await signInWithRedirect(auth, provider)
    } else if (e?.code !== 'auth/popup-closed-by-user') {
      throw e
    }
  }
}

async function signOut() { await fbSignOut(auth) }

export function useAuth() {
  return {
    user: readonly(user),
    authReady: readonly(authReady),
    isAdmin: computed(() => adminState.value === true),
    signIn,
    signOut,
  }
}
