import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'

const repoRoot = fileURLToPath(new URL('..', import.meta.url))

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Reads only this one (public) value from the repo's .env; the secrets there
  // must never reach the browser bundle.
  const { NEON_AUTH_URL } = loadEnv(mode, repoRoot, 'NEON_AUTH_URL')
  if (!NEON_AUTH_URL) throw new Error('NEON_AUTH_URL is missing from .env')

  return {
    plugins: [react(), tailwindcss()],
    define: {
      'import.meta.env.VITE_NEON_AUTH_URL': JSON.stringify(NEON_AUTH_URL),
    },
    server: {
      port: 5173,
      strictPort: true,
      proxy: { '/api': 'http://127.0.0.1:8787' },
    },
  }
})
