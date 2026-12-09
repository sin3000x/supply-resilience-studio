import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { laneApi } from './scripts/lane-api'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss(), laneApi()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'lane-catalog': ['./src/data/lanes.json'],
          'supply-reference': ['./src/data/generated/referenceBundle.json'],
        },
      },
    },
  },
  server: {
    port: 5178,
    host: '0.0.0.0',
    allowedHosts: true,
  },
  preview: {
    port: 5178,
    host: '0.0.0.0',
    allowedHosts: true,
  },
})
