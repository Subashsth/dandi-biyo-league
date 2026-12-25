import { defineConfig } from 'vite';

export default defineConfig({
  // Relative paths, so the build works in a sub-folder or an iframe.
  base: './',
  // Phaser is about 1.5 MB before compression, so the default warning is noise.
  build: { chunkSizeWarningLimit: 1700 },
});
