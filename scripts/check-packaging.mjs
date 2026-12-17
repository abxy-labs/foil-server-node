import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

const esm = await import(path.join(__dirname, '..', 'dist', 'index.js'));
const cjs = require(path.join(__dirname, '..', 'dist', 'index.cjs'));

for (const mod of [esm, cjs]) {
  assert.equal(typeof mod.Foil, 'function');
  assert.equal(typeof mod.verifyFoilToken, 'function');
  assert.equal(typeof mod.safeVerifyFoilToken, 'function');
}

// Type-check the published declarations the way a consumer on NodeNext resolution
// sees them, from both an ES module and a CommonJS module. TypeScript 7 has no
// JavaScript compiler API, so this runs the package's own tsc on a consumer project.
const typescriptManifestPath = require.resolve('typescript/package.json');
const typescriptManifest = JSON.parse(readFileSync(typescriptManifestPath, 'utf8'));
const tsc = path.join(path.dirname(typescriptManifestPath), typescriptManifest.bin.tsc);
const result = spawnSync(process.execPath, [tsc, '-p', path.join(__dirname, 'packaging', 'tsconfig.json'), '--pretty'], {
  stdio: 'inherit',
});
if (result.error) {
  throw result.error;
}
if (result.status !== 0) {
  process.exit(result.status ?? 1);
}
