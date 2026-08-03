import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    sourcemap: true,
    rollupOptions: {
      // Sharp ships native binaries and must be loaded by Electron at runtime.
      external: ['sharp'],
    },
  },
});
