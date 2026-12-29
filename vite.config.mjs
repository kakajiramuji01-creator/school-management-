import { defineConfig } from 'vite';

// Maple Drive — 3D car game. Single entry: index.html (the game).
export default defineConfig({
  base: './',
  build: { outDir: 'dist' },
  server: { host: true, port: 5173, allowedHosts: true },
  preview: { host: true, port: 4173, allowedHosts: true },
});
