// Builds the MakeFun dossier for SKYHOLD: what the game is made of, what the screenshots show and
// what was actually checked, in one JSON file next to the output.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// Node runs this .ts file directly (type stripping is on by default in current Node releases), so
// there is no build step and no dependency to install.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname ?? process.cwd());
const outDir = resolve(root, process.env.MAKEFUN_OUTPUT_DIR ?? 'out');

const hash = (buffer: Buffer) => createHash('sha256').update(buffer).digest('hex');
const relative = (path: string) => path.slice(root.length + 1).replaceAll('\\', '/');

function filesIn(dir: string, extension: RegExp): string[] {
  if (!existsSync(dir)) return [];
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...filesIn(path, extension));
    else if (extension.test(entry.name)) found.push(path);
  }
  return found.sort();
}

function manifest(paths: string[]) {
  return paths.map((path) => {
    const buffer = readFileSync(path);
    return { path: relative(path), bytes: buffer.length, sha256: hash(buffer) };
  });
}

function pngInfo(path: string) {
  const buffer = readFileSync(path);
  return {
    path: relative(path),
    bytes: buffer.length,
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
    sha256: hash(buffer),
  };
}

function readJson(path: string) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

const sources = manifest([
  join(root, 'game', 'index.html'),
  ...filesIn(join(root, 'game', 'src'), /\.js$/),
  ...filesIn(join(root, 'game', 'vendor'), /\.js$/),
  join(root, 'serve.mjs'),
  ...filesIn(join(root, 'tools'), /\.mjs$/),
]);

const screenshots = filesIn(join(root, 'screenshots'), /\.png$/).map(pngInfo);
const sourceChecks = readJson(join(outDir, 'verification.json'));
const browserReport = readJson(join(outDir, 'browser-report.json'));

const dossier = {
  project: 'SKYHOLD',
  tagline: 'A floating voxel island held up by what you dig out of it.',
  generatedAt: new Date().toISOString(),
  outputDir: relative(outDir) || '.',
  entry: 'game/index.html',
  run: 'node serve.mjs  ->  http://localhost:8080',
  controls: {
    play: 'title screen Play button (or Enter)',
    move: 'WASD, Space to jump',
    mine: 'left click (adds lift)',
    place: 'right click (adds weight)',
    blocks: '1-6 grass, dirt, stone, wood, leaves, lantern',
    release: 'Esc',
  },
  source: {
    files: sources,
    totalBytes: sources.reduce((sum, file) => sum + file.bytes, 0),
  },
  screenshots,
  checks: {
    source: sourceChecks,
    browser: browserReport,
  },
  summary: {
    sourceFiles: sources.length,
    screenshots: screenshots.length,
    browserConsoleErrors: browserReport?.consoleErrors?.length ?? null,
    titleScreenVerified: browserReport?.titleCheck?.pass ?? null,
    sourceChecksPassed: sourceChecks?.pass ?? null,
  },
};

mkdirSync(outDir, { recursive: true });
const target = join(outDir, 'dossier.json');
writeFileSync(target, `${JSON.stringify(dossier, null, 2)}\n`);

console.log(`wrote ${relative(target)}`);
console.log(
  `${dossier.summary.sourceFiles} source files, ${dossier.summary.screenshots} screenshots, ` +
    `console errors: ${dossier.summary.browserConsoleErrors ?? 'n/a'}`,
);
