import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  // relative paths: the site works the same at the root or in a subfolder (GitHub Pages)
  base: './',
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
