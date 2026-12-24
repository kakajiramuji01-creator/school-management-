import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Web build (used for the live preview and static hosting).
// Desktop (Electron) packaging reuses the same dist/ output.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: { outDir: 'dist' },
  server: { host: true, port: 5173, allowedHosts: true },
  preview: { host: true, port: 4173, allowedHosts: true },
});
