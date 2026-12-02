import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

const apiUrl = process.env.VITE_API_URL || 'http://127.0.0.1:5000/api';
let apiOrigin = 'http://127.0.0.1:5000';
try {
  apiOrigin = new URL(apiUrl).origin;
} catch {
  apiOrigin = 'http://127.0.0.1:5000';
}

const injectApiPreconnect = () => ({
  name: 'inject-api-preconnect',
  transformIndexHtml(html) {
    return html.replace(/http:\/\/127\.0\.0\.1:5000/g, apiOrigin);
  }
});

export default defineConfig({
  plugins: [react(), injectApiPreconnect()],
  worker: {
    format: 'es'
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src')
    }
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:5000',
        changeOrigin: true
      },
      '/socket.io': {
        target: 'http://127.0.0.1:5000',
        ws: true
      }
    }
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('@monaco-editor') || id.includes('monaco-editor')) {
            return 'vendor-monaco';
          }
          if (id.includes('reactflow')) {
            return 'vendor-reactflow';
          }
          if (id.includes('recharts') || id.includes('d3-')) {
            return 'vendor-recharts';
          }
          if (
            id.includes('@mediapipe') ||
            id.includes('@tensorflow') ||
            id.includes('@vladmandic/face-api')
          ) {
            return 'vendor-vision';
          }
          if (
            id.includes('node_modules/react/') ||
            id.includes('node_modules/react-dom/') ||
            id.includes('node_modules/react-router')
          ) {
            return 'vendor-react';
          }
          if (id.includes('lucide-react')) {
            return 'vendor-lucide';
          }
        }
      }
    },
    chunkSizeWarningLimit: 1000
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/tests/setup.js',
    include: ['src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    exclude: ['**/node_modules/**', '**/dist/**', '**/e2e/**', '**/.{idea,git,cache,output,temp}/**'],
    coverage: {
      provider: 'v8',
      include: ['src/hooks/**/*.{js,jsx}'],
      thresholds: {
        lines: 70
      }
    }
  }
});
