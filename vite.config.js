import { resolve } from 'node:path';

export default {
  build: {
    target: 'es2022',
    rollupOptions: { input: { main: resolve(import.meta.dirname, 'index.html'), detail: resolve(import.meta.dirname, 'detail.html') } },
  },
  optimizeDeps: { esbuildOptions: { target: 'es2022' } },
  server: { allowedHosts: ['.trycloudflare.com'] },
};
