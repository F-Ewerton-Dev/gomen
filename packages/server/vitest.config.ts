import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    server: {
      deps: {
        // node:sqlite é builtin do Node 22+; o Vite não o reconhece sozinho.
        external: ['node:sqlite'],
      },
    },
  },
});
