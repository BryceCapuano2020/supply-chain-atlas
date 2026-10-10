/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const base = process.env.SCV_BASE ?? '/';

export default defineConfig({
  base: base.endsWith('/') ? base : `${base}/`,
  plugins: [react()],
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
      // Set at the level the suite reaches, rounded down to the nearest 5 (measured 89.0 lines, 90.5
      // functions, 89.0 statements, 81.4 branches).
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
