import { createRouter, createWebHashHistory } from 'vue-router'
import HomeView from '@/views/HomeView.vue'
import ApplyView from '@/views/ApplyView.vue'
import ConnectView from '@/views/ConnectView.vue'
import TableView from '@/views/TableView.vue'
import EarthView from '@/views/EarthView.vue'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'home', component: HomeView },
    { path: '/apply', name: 'apply', component: ApplyView },
    { path: '/connect', name: 'connect', component: ConnectView },
    { path: '/table', name: 'table', component: TableView },
    { path: '/earth', name: 'earth', component: EarthView },
    { path: '/:pathMatch(.*)*', redirect: '/' }
  ],
  scrollBehavior() {
    return { top: 0 }
  }
})

export default router
