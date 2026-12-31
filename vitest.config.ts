import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // Los archivos de integración comparten la misma base *_test y S0 hace
    // DROP SCHEMA en beforeAll: se ejecutan en serie para evitar carreras.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
