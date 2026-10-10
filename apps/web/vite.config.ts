/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const base = process.env.SCV_BASE ?? '/';

export default defineConfig({
  base: base.endsWith('/') ? base : `${base}/`,
  plugins: [react()],
  build: {
    // The one chunk over Vite's default 500 kB is the lazy 50m countries atlas (countries-50m-*.js,
    // about 740 KiB raw, 225 KiB gzip). The globe loads it only when a view zooms in, and `make size`
    // counts it in the total budget. The limit sits above it, so the build is quiet about that chunk
    // and still warns about any other chunk over 800 kB.
    chunkSizeWarningLimit: 800,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.test.{ts,tsx}',
        'src/**/*.node.test.ts',
        'src/test/**',
        'src/main.tsx',
        'src/**/*.d.ts',
      ],
      reporter: ['text', 'html', 'clover'],
      // Each threshold sits a little below the level the suite reaches, rounded down to the nearest 5.
      // `make test-web` prints the figures the suite reaches on each run.
      thresholds: {
        lines: 85,
        functions: 90,
        statements: 85,
        branches: 80,
        // The contract and the data layer are the rules the atlas stands on, so each of their files
        // is held to 95 lines.
        'src/data/**': { lines: 95 },
        'src/contract/**': { lines: 95 },
      },
    },
  },
});
