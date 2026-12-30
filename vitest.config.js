import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    coverage: {
      include: ['server/src/**/*.js', 'shared/**/*.js'],
      // index.js doar pornește procesul; migrările și configurațiile nu sunt cod de aplicație.
      exclude: ['server/src/index.js', '**/*.test.js'],
      reporter: ['text', 'html'],
      thresholds: { statements: 70, branches: 60 },
    },
  },
});
