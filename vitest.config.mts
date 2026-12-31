import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
  resolve: {
    alias: {
      '@mytrack/types': resolve(import.meta.dirname, 'packages/types/src/index.ts'),
      '@mytrack/validation': resolve(import.meta.dirname, 'packages/validation/src/index.ts'),
      '@mytrack/business-logic': resolve(import.meta.dirname, 'packages/business-logic/src/index.ts'),
      '@mytrack/api': resolve(import.meta.dirname, 'packages/api/src/index.ts'),
      '@mytrack/ui': resolve(import.meta.dirname, 'packages/ui/src/index.ts'),
    },
  },
});
