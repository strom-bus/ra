import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  server: { open: true },
  build: {
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        viewer: resolve(import.meta.dirname, 'viewer.html'),
      },
    },
  },
});
