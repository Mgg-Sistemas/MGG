import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { execSync } from 'node:child_process';

// Hash del commit desplegado. Se hornea (import.meta.env.VITE_APP_VERSION) y se
// guarda en version.json solo como referencia de soporte ("¿en qué commit estoy?").
// NO se usa para avisar de actualización: eso lo decide la huella del bundle.
function appVersion(): string {
  try {
    return execSync('git rev-parse --short HEAD').toString().trim();
  } catch {
    return `b${Date.now()}`; // fallback si no hay git disponible en el build
  }
}
const APP_VERSION = appVersion();

// `version.json` dejó de emitirse públicamente por seguridad (15/12/2026):
// la detección de despliegue compara la huella del bundle en index.html.

export default defineConfig(({ command }) => ({
  base: command === 'build' ? (process.env.VITE_BASE_PATH ?? '/proyecto/') : '/',
  define: {
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(APP_VERSION),
  },
  plugins: [
    react(),
    {
      name: 'mgg-html-transform',
      transformIndexHtml(html: string) {
        const supabaseUrl = process.env.VITE_SUPABASE_URL || '';
        if (!supabaseUrl) {
          return html.replace(/<link rel="(preconnect|dns-prefetch)" href="%VITE_SUPABASE_URL%"[^>]*>\s*/g, '');
        }
        return html.replace(/%VITE_SUPABASE_URL%/g, supabaseUrl);
      },
    },
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 3000,
    open: true,
  },
  // Pre-bundla jspdf/autotable al arrancar el dev server. Sin esto, Vite los
  // re-optimiza al vuelo y crea OTRA instancia del módulo, perdiendo el parche
  // de vista previa (instalarPreviewPdf) → el PDF se baja directo en vez de
  // mostrarse en el visor. Fijarlos mantiene una sola instancia estable.
  optimizeDeps: {
    include: ['jspdf', 'jspdf-autotable', 'xlsx-js-style'],
  },
  build: {
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        // Vendors estables en chunks separados: se cachean entre deploys y
        // se descargan en paralelo, en vez de re-bajar ~400kB ante cada cambio.
        manualChunks(id) {
          // El helper de precarga de Vite (__vitePreload) lo usa el entry; si cae
          // en el chunk 'pdf', el entry lo importa estático y precarga ~200kB de
          // jsPDF en el arranque. Lo fijamos en 'react' (siempre presente).
          if (id.includes('preload-helper') || id.includes('modulepreload')) return 'react';
          if (!id.includes('node_modules')) return;
          if (id.includes('@supabase')) return 'supabase';
          if (id.includes('react-router') || id.includes('/history/')) return 'router';
          if (id.includes('react-dom') || id.includes('/react/') || id.includes('/scheduler/')) return 'react';
          // Librerías pesadas que solo se cargan bajo demanda (PDF/Excel/captura):
          // nombre de chunk estable → el navegador conserva la caché entre deploys.
          if (id.includes('jspdf') || id.includes('/canvg/') || id.includes('dompurify')) return 'pdf';
          if (id.includes('xlsx')) return 'xlsx';
          if (id.includes('html2canvas')) return 'html2canvas';
        },
      },
    },
  },
}));
