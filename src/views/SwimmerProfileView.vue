<template>
  <SwimmerProfile v-if="user" />
  <div v-else class="container gate">
    <div class="panel">
      <template v-if="!authReady">Loading…</template>
      <template v-else>
        <h1>Swimmer history</h1>
        <p class="muted">Sign in to see a swimmer's times across every gala.</p>
        <button class="btn-primary" @click="onSignIn">Sign in with Google</button>
        <p v-if="err" class="error">{{ err }}</p>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
// The cross-gala history is for signed-in users only. This only gates the page:
// the underlying results are still publicly readable, as the gala view needs them.
import { ref } from 'vue'
import SwimmerProfile from '../components/SwimmerProfile.vue'
import { useAuth } from '../composables/useAuth'

const { user, authReady, signIn } = useAuth()
const err = ref('')
async function onSignIn() {
  err.value = ''
  try { await signIn() } catch (e: any) { err.value = `Sign-in failed: ${e?.message ?? e}` }
}
</script>

<style scoped>
.gate { max-width: 520px; }
.panel { background: rgba(255, 255, 255, 0.05); border-radius: 12px; padding: 24px; margin-top: 24px; }
h1 { font-size: 1.5rem; color: #00d9ff; margin-bottom: 8px; text-align: left; }
.muted { color: #888; margin-bottom: 16px; }
.error { color: #ff6b6b; margin-top: 10px; }
.btn-primary { background: #00d9ff; color: #000; border: none; border-radius: 8px; padding: 10px 18px; font-weight: 600; cursor: pointer; }
</style>
