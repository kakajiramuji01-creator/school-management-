import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Web build (used for the live preview and static hosting).
// Desktop (Electron) packaging reuses the same dist/ output.
// Entries: the 3D car game is the front door (index.html → /),
// the school app lives at school.html, and car-game.html is a
// redirect to the game (old links keep working).
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        school: resolve(import.meta.dirname, 'school.html'),
        game: resolve(import.meta.dirname, 'car-game.html'),
      },
    },
  },
  server: { host: true, port: 5173, allowedHosts: true },
  preview: { host: true, port: 4173, allowedHosts: true },
});
