import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // dev only: forward /api to the Express server so no CORS setup is needed locally
    proxy: { '/api': { target: 'http://localhost:5000', changeOrigin: true } },
  },
});
