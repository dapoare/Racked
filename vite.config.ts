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
  server: { port: 5173, open: true },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        logos: resolve(__dirname, 'logos.html'),
      },
    },
  },
});
