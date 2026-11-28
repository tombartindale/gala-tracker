import { createRouter, createWebHistory } from 'vue-router'
import GalaView from './views/GalaView.vue'
import { waitForAuth, isAdminNow } from './composables/useAuth'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'home', component: GalaView },
    { path: '/swimmer/:name', name: 'swimmer', component: GalaView },
    { path: '/club/:club', name: 'club', component: GalaView },
    { path: '/gala/:galaId', name: 'gala', component: GalaView },
    { path: '/gala/:galaId/swimmer/:name', name: 'gala-swimmer', component: GalaView },
    { path: '/gala/:galaId/club/:club', name: 'gala-club', component: GalaView },
    // Cross-gala history for one swimmer (?club=<club key> when several share the name)
    { path: '/profile/:name', name: 'profile', component: () => import('./views/SwimmerProfileView.vue') },
    { path: '/me', name: 'me', component: () => import('./views/MeView.vue') },
    { path: '/admin', name: 'admin', component: () => import('./views/AdminView.vue'), meta: { admin: true } },
  ],
})

// UI-only guard — Firestore rules and the callable function enforce admin access server-side
router.beforeEach(async to => {
  if (!to.meta.admin) return true
  await waitForAuth()
  return isAdminNow() ? true : { name: 'home' }
})

export default router
