import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { viteStaticCopy } from 'vite-plugin-static-copy'
import { fileURLToPath, URL } from 'node:url'

// 卫星低模与 Draco 解码器复制到 assets/，供 Three 卫星图层加载
export default defineConfig({
  base: './',
  publicDir: 'public',
  plugins: [
    vue(),
    viteStaticCopy({
      targets: [
        { src: 'static/models/*', dest: 'assets/models' },
        { src: 'static/draco/*', dest: 'assets/draco' }
      ]
    })
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  server: {
    port: 1234,
    host: '127.0.0.1'
  },
  preview: {
    port: 1234,
    host: '127.0.0.1'
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    chunkSizeWarningLimit: 6000
  }
})
