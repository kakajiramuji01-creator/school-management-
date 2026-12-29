import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

// Web build (used for the live preview and static hosting).
// Desktop (Electron) packaging reuses the same dist/ output.
// Pages: the school app (index.html), the standalone car game (game.html) and the Google 3D map drive (map.html).
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        game: fileURLToPath(new URL('./game.html', import.meta.url)),
        maps: fileURLToPath(new URL('./map.html', import.meta.url)),
      },
    },
  },
  server: { host: true, port: 5173, allowedHosts: true },
  preview: { host: true, port: 4173, allowedHosts: true },
});
