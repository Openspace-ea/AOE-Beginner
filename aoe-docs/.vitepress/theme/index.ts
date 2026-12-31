import DefaultTheme from 'vitepress/theme'
import type { Theme } from 'vitepress'
import FieldExplorer from './components/FieldExplorer.vue'
import OrbitCalculator from './components/OrbitCalculator.vue'
import OpenApiViewer from './components/OpenApiViewer.vue'
import './custom.css'

const theme: Theme = {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component('FieldExplorer', FieldExplorer)
    app.component('OrbitCalculator', OrbitCalculator)
    app.component('OpenApiViewer', OpenApiViewer)
  }
}

export default theme
