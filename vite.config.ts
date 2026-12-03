import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Ignore backend data/server files so DB writes (e.g. Present In/Out) never trigger Vite page reloads.
      watch: process.env.DISABLE_HMR === 'true'
        ? null
        : {
            ignored: ['**/data/**', '**/server/**', '**/api/**', '**/scripts/**', '**/dist/**'],
          },
    },
  };
});
