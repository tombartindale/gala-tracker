<template>
  <div class="topbar">
    <router-link v-if="route.name === 'admin' || route.name === 'me' || route.name === 'profile'" to="/" class="topbar-link">← Results</router-link>
    <span class="topbar-spacer" />
    <template v-if="authReady">
      <button v-if="!user" class="topbar-btn" @click="onSignIn">Sign in</button>
      <template v-else>
        <router-link v-if="isAdmin" to="/admin" class="topbar-link">Admin</router-link>
        <a href="/" class="topbar-link" @click.prevent="openMySwimmers">★ My swimmers</a>
        <router-link to="/me" class="topbar-link">Settings</router-link>
        <span class="topbar-user" :title="user.email ?? ''">
          <img v-if="user.photoURL" :src="user.photoURL" alt="" referrerpolicy="no-referrer" class="topbar-avatar" />
          <span class="topbar-name">{{ user.displayName || user.email }}</span>
        </span>
        <button class="topbar-btn topbar-btn--ghost" @click="signOut">Sign out</button>
      </template>
    </template>
  </div>
  <p v-if="signInError" class="topbar-error">{{ signInError }}</p>
  <router-view />
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuth } from './composables/useAuth'
import { usePrefs, showAllSwimmers } from './composables/usePrefs'

const route = useRoute()
const { user, authReady, isAdmin, signIn, signOut } = useAuth()
const signInError = ref('')
const router = useRouter()
const { hasPrefs } = usePrefs()

// Live results filtered to the user's swimmers; first-time users go to settings to pick some
function openMySwimmers() {
  if (!hasPrefs.value) { router.push({ name: 'me' }); return }
  showAllSwimmers.value = false
  const g = route.params.galaId as string | undefined
  router.push(g && route.name?.toString().startsWith('gala') ? { name: 'gala', params: { galaId: g } } : { name: 'home' })
}

async function onSignIn() {
  signInError.value = ''
  try { await signIn() } catch (e: any) { signInError.value = `Sign-in failed: ${e?.message ?? e}` }
}
</script>

<style>
* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

body {
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%);
  min-height: 100vh;
  color: #e4e4e4;
  padding: 20px;
}

.container {
  max-width: 1100px;
  margin: 0 auto;
}

.topbar {
  max-width: 1100px;
  margin: -8px auto 12px;
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 0.85rem;
  flex-wrap: wrap;
}
.topbar-spacer { flex: 1; }
.topbar-link { color: #00d9ff; text-decoration: none; }
.topbar-link:hover { text-decoration: underline; }
.topbar-link.router-link-exact-active { color: #fff; }
.topbar-user { display: inline-flex; align-items: center; gap: 6px; color: #aaa; }
.topbar-avatar { width: 22px; height: 22px; border-radius: 50%; }
.topbar-btn {
  background: #00d9ff; color: #000; border: none; border-radius: 6px;
  padding: 5px 12px; font-size: 0.85rem; font-weight: 600; cursor: pointer;
}
.topbar-btn--ghost { background: transparent; color: #aaa; border: 1px solid #444; font-weight: 400; }
.topbar-btn--ghost:hover { color: #fff; border-color: #888; }
.topbar-error { max-width: 1100px; margin: 0 auto 12px; color: #ff6b6b; font-size: 0.85rem; text-align: right; }

@media (max-width: 600px) {
  .topbar-name { display: none; }
}
</style>
