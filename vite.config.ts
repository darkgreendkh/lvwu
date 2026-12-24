/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

export default defineConfig({
  // Blender, what it is making and pictures for comparing are none of the page's business: watching all that kept two processor cores busy.
  server: { watch: { ignored: ['tools', 'build', 'dist', 'assets/raw', 'docs', 'blender', 'tests/pictures'].map((d) => `**/${d}/**`) } },
  build: { chunkSizeWarningLimit: 6000 },
  test: { environment: 'node', testTimeout: 20000 },
});
