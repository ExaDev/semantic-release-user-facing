import { defineConfig } from 'vitest/config';

/** Installs the packed package into a throwaway project beside one semantic-release major, named by `SEMANTIC_RELEASE_MAJOR`. It needs the registry, so it is not part of `pnpm test`; CI runs it once per supported major. */
export default defineConfig({
  test: {
    include: ['test/consumer/**/*.e2e.test.ts'],
    testTimeout: 60_000,
    globalSetup: ['./test/global-setup.ts'],
  },
});
