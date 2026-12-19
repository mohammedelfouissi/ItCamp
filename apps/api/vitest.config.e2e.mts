import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    environment: 'node',
    testTimeout: 30_000,
    hookTimeout: 30_000,
    fileParallelism: false,
    // NFR-10 : 80 % au moins sur les modules critiques. Mesuré ici, contre une vraie base (`pnpm test:e2e:cov`).
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: [
        'src/**/*.module.ts',
        'src/**/*.spec.ts',
        'src/cli/**',
        'src/main.ts',
        'src/worker.ts',
      ],
      reportsDirectory: './coverage-e2e',
      reporter: ['text', 'json-summary'],
      thresholds: {
        'src/{auth,admin,courses,learning,assessment,security,audit}/**': { lines: 80 },
      },
    },
  },
});
