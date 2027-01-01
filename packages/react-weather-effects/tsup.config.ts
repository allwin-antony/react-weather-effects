import { readFile, writeFile } from 'node:fs/promises';
import { defineConfig } from 'tsup';
import { libraryConfig } from '../../tsup.config.base';

const internalPackages = [/^@react-weather-effects\/(core|effects)(\/|$)/];

export default defineConfig({
  ...libraryConfig,
  external: ['react', /^react\//],
  noExternal: internalPackages,
  dts: { resolve: internalPackages },
  // Marks the package as client code for React Server Components. Rollup, which tsup uses for
  // treeshake, strips a banner directive. Staying on line 1 keeps source map lines correct.
  async onSuccess() {
    for (const file of ['dist/index.mjs', 'dist/index.cjs']) {
      await writeFile(file, `"use client";${await readFile(file, 'utf8')}`);
    }
  },
});
