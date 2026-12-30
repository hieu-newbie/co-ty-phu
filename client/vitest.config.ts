import { defineConfig } from 'vitest/config';
import path from 'node:path';
import { modelsManifestPlugin } from './vite.config';

export default defineConfig({
  plugins: [modelsManifestPlugin()],
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, '../shared'),
    },
  },
  test: {
    environment: 'node',
    include: ['src/__tests__/**/*.test.ts'],
  },
});
