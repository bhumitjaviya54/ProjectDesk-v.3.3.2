import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import 'dotenv/config'
const target = 'http://127.0.0.1:' + (process.env.PORT || 4000)
export default defineConfig({
  root: 'client',
  plugins: [react(), tailwindcss()],
  build: { outDir: '../dist', emptyOutDir: true },
  server: {
    fs: { allow: ['.', '../node_modules'] },
    headers: { 'Referrer-Policy': 'no-referrer-when-downgrade' },
    port: 5173,
    strictPort: true,
    proxy: { '/api': target, '/socket.io': { target, ws: true } },
  },
})
