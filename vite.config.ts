import { defineConfig } from 'vite';

export default defineConfig({
  root: 'client',
  server: { host: true },
  build: { outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 900 },
});
