import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The API listens on this computer only. The page calls /api, and the dev server forwards it, so
// the browser sees one origin and needs no CORS.
const API_PORT = 3001
const API_PREFIX = '/api'

const proxy = {
  [API_PREFIX]: {
    target: `http://127.0.0.1:${API_PORT}`,
    rewrite: (path: string) => path.replace(new RegExp(`^${API_PREFIX}`), ''),
  },
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The '@/' imports of apps/web/src, as paths in tsconfig.json.
  resolve: { tsconfigPaths: true },
  server: { proxy },
  preview: { proxy },
})
