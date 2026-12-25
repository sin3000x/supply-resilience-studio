import { defineConfig, loadEnv, type ProxyOptions } from 'vite'
import react from '@vitejs/plugin-react'
import { laneApi } from './scripts/lane-api'
import { mirofishMockApi } from './scripts/mirofish-mock-api'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const { MULTIMODAL_ROUTER_URL } = loadEnv(mode, process.cwd(), 'MULTIMODAL_ROUTER_')
  const { MIROFISH_AGENT_URL } = loadEnv(mode, process.cwd(), 'MIROFISH_')
  const mirofishTarget = MIROFISH_AGENT_URL?.trim()

  const proxy: Record<string, ProxyOptions> = {
    '^/api/router/v1/(?:nodes|routes(?:/compare)?|model/params)(?:\\?|$)': {
      target: MULTIMODAL_ROUTER_URL || 'http://127.0.0.1:4180',
      changeOrigin: true,
      rewrite: (path: string) => path.replace(/^\/api\/router/, ''),
    },
  }

  if (mirofishTarget) {
    proxy['/api/mirofish'] = {
      target: mirofishTarget,
      changeOrigin: true,
      timeout: 180_000,
      proxyTimeout: 180_000,
      rewrite: (path: string) => path.replace(/^\/api\/mirofish/, ''),
    }
  }

  return {
    plugins: [
      react(),
      tailwindcss(),
      laneApi(),
      ...(mirofishTarget ? [] : [mirofishMockApi()]),
    ],
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            'lane-catalog': ['./data/internal/lanes.json'],
            'supply-reference': ['./src/generated/referenceBundle.json'],
          },
        },
      },
    },
    server: {
      port: 5178,
      host: '0.0.0.0',
      allowedHosts: true,
      proxy,
    },
    preview: {
      port: 5178,
      host: '0.0.0.0',
      allowedHosts: true,
      proxy,
    },
  }
})
