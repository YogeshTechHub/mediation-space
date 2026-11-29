import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

function readPackageVersion(): string {
  try {
    const pkg = JSON.parse(
      readFileSync(new URL('./package.json', import.meta.url), 'utf-8'),
    ) as { version?: string };
    const parts = (pkg.version ?? '1.0.0').trim().split('.');
    return parts.length === 3 && parts[2] === '0'
      ? `${parts[0]}.${parts[1]}`
      : (pkg.version ?? '1.0');
  } catch {
    return '1.0';
  }
}

// Supports both Capacitor Android (`./`) and GitHub Pages (`/mediation-space/` via VITE_BASE_PATH)
export default defineConfig(() => {
  const base = process.env.VITE_BASE_PATH || './';
  const defaultVersion = readPackageVersion();

  return {
    base,
    define: {
      'import.meta.env.VITE_APP_VERSION': JSON.stringify(
        process.env.VITE_APP_VERSION || defaultVersion,
      ),
    },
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
