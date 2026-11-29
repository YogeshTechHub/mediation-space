import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Supports both Capacitor Android (`./`) and GitHub Pages (`/mediation-space/` via VITE_BASE_PATH)
export default defineConfig(() => {
  const base = process.env.VITE_BASE_PATH || './';

  return {
    base,
    plugins: [react()],
    build: {
      outDir: 'dist',
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks: {
            react: ['react', 'react-dom'],
            firebase: ['firebase/app', 'firebase/auth', 'firebase/firestore'],
          },
        },
      },
    },
    test: {
      globals: true,
      environment: 'jsdom',
    },
  };
});
