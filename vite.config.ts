import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'world-geometry': ['./src/data/worldGeo.json'],
          'supply-reference': ['./src/data/referenceBundle.json'],
        },
      },
    },
  },
  server: {
    port: 5178,
    host: '127.0.0.1',
  },
})
