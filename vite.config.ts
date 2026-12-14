import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // The API runs on its own port in development; the browser talks to Vite only.
    proxy: { '/api': { target: `http://localhost:${process.env.API_PORT ?? 4000}`, changeOrigin: false } },
  },
  build: {
    rolldownOptions: {
      output: {
        // Keep the heavy chart and map libraries out of the main bundle.
        manualChunks(id: string) {
          if (id.includes('node_modules/recharts') || id.includes('node_modules/d3-')) return 'charts'
          if (id.includes('node_modules/leaflet')) return 'map'
          return undefined
        },
      },
    },
  },
})
