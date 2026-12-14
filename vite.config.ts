import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// VITE_BASE: "/" with a custom domain, "/<repo>/" on username.github.io/<repo>
export default defineConfig({
  base: process.env.VITE_BASE || '/',
  plugins: [react()],
  build: { chunkSizeWarningLimit: 700 },
})
