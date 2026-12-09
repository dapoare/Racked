import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
// @ts-expect-error plain JS module shared with server.mjs
import { attachRelay } from './relay.mjs';

export default defineConfig({
  plugins: [
    react(),
    // Same online-play relay as production, so `npm run dev` can host and join games.
    { name: 'racked-relay', configureServer(s) { if (s.httpServer) attachRelay(s.httpServer); } },
  ],
  // /api and /admin go to the Django backend (cd backend && .venv/Scripts/python manage.py runserver)
  server: { port: 5173, open: true, proxy: Object.fromEntries(['/api', '/admin'].map((p) => [p, { target: process.env.BACKEND_URL || 'http://127.0.0.1:8000', changeOrigin: true, xfwd: true }])) },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        logos: resolve(__dirname, 'logos.html'),
      },
    },
  },
});
