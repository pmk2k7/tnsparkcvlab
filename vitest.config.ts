import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.ts'],
    // The suite is small and CPU-bound; keep output readable in CI logs.
    reporters: ['default'],
  },
});
