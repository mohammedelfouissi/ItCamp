import { defineConfig } from 'vitest/config';

// Vite 8 (oxc) respecte experimentalDecorators/emitDecoratorMetadata du tsconfig,
// nécessaires à l'injection de dépendances NestJS.
export default defineConfig({
  test: {
    root: './',
    include: ['src/**/*.spec.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/main.ts', 'src/**/*.module.ts', 'src/**/*.spec.ts'],
      reportsDirectory: './coverage',
    },
  },
});
