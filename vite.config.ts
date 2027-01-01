import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

function commitHash(): string {
  const fromCi = process.env.GITHUB_SHA;
  if (fromCi) return fromCi.slice(0, 7);
  try {
    return execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return 'local';
  }
}

export default defineConfig({
  // Relative asset URLs work both at a GitHub Pages project path and at a domain root.
  base: './',
  define: { __COMMIT__: JSON.stringify(commitHash()), __VERSION__: JSON.stringify((JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }).version) },
  // Simulated drives are slow on a busy machine.
  test: { testTimeout: 60_000 },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
});
