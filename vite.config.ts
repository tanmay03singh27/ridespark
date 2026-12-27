import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Inlined data: URLs would be blocked by the server's Content Security Policy.
  build: { assetsInlineLimit: 0 },
  // One origin in development too, so the session cookie behaves as it does in production.
  server: { proxy: { '/api': 'http://localhost:4000' } },
})
