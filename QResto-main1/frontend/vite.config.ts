import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function attachProxyErrorHandler(proxy: any) {
  proxy.on('error', (_err: any, _req: any, res: any) => {
    if (res && typeof res.writeHead === 'function' && !res.headersSent) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          error:
            'Kitchen backend server (port 5000) is starting up or unavailable. Make sure the backend terminal is running.',
          code: 'BACKEND_UNAVAILABLE',
        })
      );
    }
  });
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'react-router-dom', '@tanstack/react-query'],
          charts: ['recharts'],
          network: ['axios', 'socket.io-client'],
        },
      },
    },
  },
  server: {
    host: true,
    allowedHosts: true,
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        xfwd: true,
        configure: attachProxyErrorHandler,
      },
      '/uploads': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        xfwd: true,
        configure: attachProxyErrorHandler,
      },
      '/socket.io': {
        target: 'http://localhost:5000',
        ws: true,
        xfwd: true,
        configure: (proxy: any) => {
          proxy.on('error', () => {
            // Suppress noisy ECONNREFUSED logs while backend boots
          });
        },
      },
    },
  },
});
