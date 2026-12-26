import { defineConfig } from 'vite'

// Relative base, so the same build works on GitHub Pages and on any other static host.
export default defineConfig({
  base: './',
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
})
