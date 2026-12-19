import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(({ mode }) => {
  return {
    base: './',
    // Empacotar apenas recursos importados pela aplicação.
    publicDir: false,
    envPrefix: mode === 'desktop' ? [] : 'VITE_',
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
        html2canvas: 'html2canvas-pro',
      },
    },
    server: {
      fs: {
        strict: true,
        allow: [__dirname],
        deny: [
          '.env', '.env.*', '*.{crt,pem,key,lic,dat}', '**/.git/**', '**/build/**',
          '**/issuer/**', '**/SEGURANCA.md', '**/ARIA-Administracao*', '**/ARIA-Administracao*/**',
          '**/Verificacao-ARIA*.md', '**/autorizacao*.json'
        ],
      },
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
