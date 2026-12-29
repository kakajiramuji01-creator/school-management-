import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Web build (used for the live preview and static hosting).
// Desktop (Electron) packaging reuses the same dist/ output.
// Two entries: the school app (index.html) and the standalone
// 3D car game (car-game.html → /car-game.html).
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        game: resolve(import.meta.dirname, 'car-game.html'),
      },
    },
  },
  server: { host: true, port: 5173, allowedHosts: true },
  preview: { host: true, port: 4173, allowedHosts: true },
});
