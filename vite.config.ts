import { readFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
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
  // Only a GitHub Pages deployment publishes live metadata. The Android bundle must stay
  // self-contained so it neither duplicates a catalog asset nor depends on the network.
  const pagesDeploy = Boolean(process.env.VITE_BASE_PATH) && process.env.VITE_BASE_PATH !== './';
  const defaultVersion = readPackageVersion();
  const buildId = randomUUID();
  const catalogSource = readFileSync(new URL('./src/data/catalog.json', import.meta.url), 'utf8');
  const compactCatalog = JSON.stringify(JSON.parse(catalogSource));
  const catalogRevision = createHash('sha256').update(compactCatalog).digest('hex');

  return {
    base,
    define: {
      'import.meta.env.VITE_SHELL_BUILD_ID': JSON.stringify(buildId),
      'import.meta.env.VITE_CATALOG_REVISION': JSON.stringify(catalogRevision),
      'import.meta.env.VITE_APP_VERSION': JSON.stringify(
        process.env.VITE_APP_VERSION || defaultVersion,
      ),
    },
    plugins: [react(), {
      name: 'live-pages-metadata',
      apply: 'build',
      generateBundle() {
        // Android's bundled shell reads the published Pages manifest instead.
        if (!pagesDeploy) return;
        this.emitFile({ type: 'asset', fileName: 'live.json', source: JSON.stringify({ schema: 1, buildId, catalogRevision }) });
        this.emitFile({ type: 'asset', fileName: `catalog-${catalogRevision}.json`, source: compactCatalog });
      },
    }],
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
