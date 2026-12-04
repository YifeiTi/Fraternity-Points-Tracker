import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Ignore the retained Next.js PostCSS configuration.
  css: { postcss: { plugins: [] } },
  server: { port: 5173, strictPort: true },
});
