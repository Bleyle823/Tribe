import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const API = process.env.TRIBE_API ?? process.env.BOTHQ_API ?? process.env.GROKBOT_API ?? 'http://localhost:8787';

/** Vite's proxy forwards the browser's tunnel headers; the API treats those as non-local and disables dev login. */
const STRIP_ON_API_PROXY = ['forwarded', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-real-ip', 'via'];

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@shared': fileURLToPath(new URL('../server/src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    host: true,
    // Cursor port-forward previews use *.agent.cvm.dev or *.cursorvm.com Host headers.
    allowedHosts: ['.agent.cvm.dev', '.cvm.dev', '.cursorvm.com', '.cursor.com', 'localhost', '127.0.0.1'],
    // HTTPS preview tunnels terminate TLS; HMR must use wss on 443.
    hmr: {
      protocol: 'wss',
      clientPort: 443,
    },
    proxy: {
      '/api': {
        target: API,
        changeOrigin: false,
        ws: true,
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyReq, req) => {
            if (req.headers['x-forwarded-proto'] === 'https') proxyReq.setHeader('x-tribe-https', '1');
            for (const h of STRIP_ON_API_PROXY) proxyReq.removeHeader(h);
          });
        },
      },
    },
  },
  // noVNC uses top-level await, so target ES2022+.
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
});
