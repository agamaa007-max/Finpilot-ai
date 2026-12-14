import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],

  base: '/Finpilot-ai/',

  server: {
    port: 5173,
    strictPort: false,
  },
});
