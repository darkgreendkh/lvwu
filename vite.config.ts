/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

export default defineConfig({
  build: { chunkSizeWarningLimit: 6000 },
  test: { environment: 'node', testTimeout: 20000 },
});
