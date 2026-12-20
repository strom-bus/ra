import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  // rutas relativas: la web funciona igual en la raíz o en una subcarpeta (GitHub Pages)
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
