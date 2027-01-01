import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relativePath) => readFile(path.join(root, relativePath), 'utf8');

function localPath(specifier, importer) {
  if (!specifier.startsWith('.')) return null;
  const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(importer), specifier));
  assert.ok(!resolved.startsWith('../'), `Import escapes repository root: ${importer} -> ${specifier}`);
  return resolved;
}

function importsFromJavaScript(source, importer) {
  const specifiers = [];
  const patterns = [
    /\b(?:import|export)\s+(?:[^'";]*?\s+from\s*)?['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      const resolved = localPath(match[1], importer);
      if (resolved) specifiers.push(resolved);
    }
  }
  return specifiers;
}

async function collectApplicationAssets() {
  const html = await read('index.html');
  const entryPoints = [];
  for (const match of html.matchAll(/<script\b[^>]*\bsrc=["']\.\/([^"']+)["'][^>]*>/gi)) {
    entryPoints.push(match[1]);
  }
  for (const match of html.matchAll(/<link\b(?=[^>]*\brel=["']stylesheet["'])[^>]*\bhref=["']\.\/([^"']+)["'][^>]*>/gi)) {
    entryPoints.push(match[1]);
  }

  const visited = new Set();
  const pending = [...entryPoints];
  while (pending.length) {
    const current = pending.pop();
    if (visited.has(current)) continue;
    visited.add(current);
    const source = await read(current);
    if (current.endsWith('.js')) pending.push(...importsFromJavaScript(source, current));
    if (current.endsWith('.css')) {
      for (const match of source.matchAll(/@import\s+(?:url\()?\s*['"]?([^'")\s]+)['"]?\s*\)?/g)) {
        const resolved = localPath(match[1], current);
        if (resolved) pending.push(resolved);
      }
    }
  }
  return [...visited].sort();
}

function shellFilesFromServiceWorker(source) {
  const match = source.match(/const\s+SHELL_FILES\s*=\s*\[([\s\S]*?)\n\];/);
  assert.ok(match, 'SHELL_FILES array not found in service-worker.js');
  return [...match[1].matchAll(/['"]([^'"]+)['"]/g)].map((item) => item[1]);
}

test('service-worker shell contains every local JS module and stylesheet reachable from index.html', async () => {
  const reachable = await collectApplicationAssets();
  const serviceWorker = await read('service-worker.js');
  const shell = shellFilesFromServiceWorker(serviceWorker);
  const normalizedShell = new Set(shell.map((item) => item.replace(/^\.\//, '')));
  const missing = reachable.filter((item) => !normalizedShell.has(item));
  assert.deepEqual(missing, [], `Files reachable from index.html but absent from SHELL_FILES: ${missing.join(', ')}`);
});

test('every path in SHELL_FILES exists in the repository', async () => {
  const serviceWorker = await read('service-worker.js');
  const shell = shellFilesFromServiceWorker(serviceWorker);
  assert.equal(new Set(shell).size, shell.length, 'SHELL_FILES contains duplicate paths');
  for (const item of shell) {
    const target = path.resolve(root, item);
    assert.ok(target === root || target.startsWith(root + path.sep), `SHELL_FILES path escapes repository: ${item}`);
    await stat(target);
  }
});
