import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Web build (used for the live preview and static hosting).
// Desktop (Electron) packaging reuses the same dist/ output.
//
// /api is proxied to the backend server (server/server.mjs on :5174)
// during development. The browser only ever calls relative URLs, so the
// same build works unchanged behind the Arena preview host, on a LAN,
// or served directly by the backend (`npm start`).
const API_PROXY = {
  '/api': {
    target: 'http://127.0.0.1:5174',
    changeOrigin: true,
  },
};

export default defineConfig({
  plugins: [react()],
  base: './',
  build: { outDir: 'dist' },
  server: { host: true, port: 5173, allowedHosts: true, proxy: API_PROXY },
  preview: { host: true, port: 4173, allowedHosts: true, proxy: API_PROXY },
});
