import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: ['src/index.ts', 'src/notes.ts'],
  root: 'src',
  // ESM only: semantic-release imports a plugin and rejects a CommonJS build, whose default export is a namespace object. `require()` still loads these entries on every Node version `engines` allows.
  format: ['esm'],
  dts: true,
  platform: 'node',
  // Keeps the .js extension package.json's exports map names; on the node platform tsdown would otherwise emit .mjs.
  fixedExtension: false,
  clean: true,
});
