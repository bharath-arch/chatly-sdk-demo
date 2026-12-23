import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const server = process.env.SERVER_URL ?? 'http://127.0.0.1:8080'

export default defineConfig({
  plugins: [
    react(),
  ],
  server: {
    port: 5173,
    // The demo server, on the same address as the page
    proxy: {
      '/api': server,
      '/ws': { target: server, ws: true },
    },
  },
})
