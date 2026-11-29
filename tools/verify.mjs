// Static checks for SKYHOLD, run without a browser: every module must parse, every DOM hook the
// scripts ask for must exist in index.html, the game must not reach the network, and the static
// server must hand every file back with the right content type.
//
//   node tools/verify.mjs      (writes out/verification.json; exits non-zero on any failure)

import { spawn } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const ROOT = resolve(import.meta.dirname, '..');
const OUT = join(ROOT, 'out');
const html = readFileSync(join(ROOT, 'game', 'index.html'), 'utf8');
const modules = readdirSync(join(ROOT, 'game', 'src'))
  .filter((name) => name.endsWith('.js'))
  .sort();

const results = { pass: true, syntax: [], dom: [], offline: [], serve: [] };

function fail(group, message) {
  results.pass = false;
  results[group].push({ ok: false, message });
}

function ok(group, message) {
  results[group].push({ ok: true, message });
}

// ---- syntax -----------------------------------------------------------------------------------

const scratch = mkdtempSync(join(tmpdir(), 'skyhold-check-'));
try {
  for (const name of modules) {
    const copy = join(scratch, name.replace(/\.js$/, '.mjs'));
    copyFileSync(join(ROOT, 'game', 'src', name), copy);
    const check = spawn(process.execPath, ['--check', copy], { stdio: 'pipe' });
    const code = await new Promise((done) => check.on('exit', (status) => done(status ?? 1)));
    if (code === 0) ok('syntax', `${name} parses`);
    else fail('syntax', `${name} does not parse`);
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

// ---- DOM hooks --------------------------------------------------------------------------------

const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]));
// Elements the scripts build at runtime rather than markup in index.html.
const dynamicIds = new Set(['shot-warning-style']);
const dataAttrs = new Set([...html.matchAll(/\bdata-[a-z-]+/g)].map((match) => match[0]));
const classes = new Set([
  ...[...html.matchAll(/\bclass="([^"]+)"/g)].flatMap((match) => match[1].split(/\s+/)),
]);

const scripts = modules.map((name) => ({
  name,
  source: readFileSync(join(ROOT, 'game', 'src', name), 'utf8'),
}));

for (const { name, source } of scripts) {
  for (const match of source.matchAll(/getElementById\('([^']+)'\)/g)) {
    if (ids.has(match[1]) || dynamicIds.has(match[1])) ok('dom', `${name}: #${match[1]} exists`);
    else fail('dom', `${name}: missing #${match[1]}`);
  }
  for (const match of source.matchAll(/querySelector\('\[(data-[a-z-]+)\]'\)/g)) {
    if (dataAttrs.has(match[1])) ok('dom', `${name}: [${match[1]}] exists`);
    else fail('dom', `${name}: missing [${match[1]}]`);
  }
  for (const match of source.matchAll(/querySelector\('\.([a-z-]+)'\)/g)) {
    if (classes.has(match[1])) ok('dom', `${name}: .${match[1]} exists`);
    else fail('dom', `${name}: missing .${match[1]}`);
  }
}

const hooks = {
  'data-play': 'title Play button',
  'data-restart': 'restart button',
  'data-altitude-fill': 'altitude gauge fill',
  'data-slots': 'hotbar slots',
  'data-sunstones': 'sunstone tally',
};
for (const [hook, label] of Object.entries(hooks)) {
  if (dataAttrs.has(hook)) ok('dom', `${hook} (${label}) exists`);
  else fail('dom', `missing ${hook} (${label})`);
}
if (ids.has('title') && ids.has('hud') && ids.has('ending')) ok('dom', 'title, HUD and ending layers exist');
else fail('dom', 'one of the title / HUD / ending layers is missing');

// ---- offline ----------------------------------------------------------------------------------

const NETWORK = [/\bfetch\s*\(/, /XMLHttpRequest/, /https?:\/\//, /@import/, /url\(\s*['"]?https?:/];
const offlineTargets = scripts.filter(({ name }) => name !== 'shots.js');
for (const { name, source } of offlineTargets) {
  const code = source.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const hit = NETWORK.find((pattern) => pattern.test(code));
  if (hit) fail('offline', `${name} reaches the network (${hit})`);
  else ok('offline', `${name} is self-contained`);
}
const htmlCode = html.replace(/<!--[\s\S]*?-->/g, '');
if (/https?:\/\//.test(htmlCode) || /\bsrc="(?!\.\/)/.test(htmlCode)) {
  fail('offline', 'index.html references a remote resource');
} else {
  ok('offline', 'index.html only references local files');
}

// ---- static server ----------------------------------------------------------------------------

const PORT = 8141;
const BASE = `http://127.0.0.1:${PORT}`;
const server = spawn(process.execPath, [join(ROOT, 'serve.mjs'), '--port', String(PORT)], {
  cwd: ROOT,
  stdio: 'ignore',
});

try {
  let up = false;
  for (let attempt = 0; attempt < 40 && !up; attempt += 1) {
    try {
      up = (await fetch(`${BASE}/`)).ok;
    } catch {
      await sleep(100);
    }
  }
  if (!up) fail('serve', 'server did not start');

  const wanted = [
    ['/', 'text/html; charset=utf-8'],
    ['/src/main.js', 'text/javascript; charset=utf-8'],
    ['/src/shots.js', 'text/javascript; charset=utf-8'],
    ['/src/sfx.js', 'text/javascript; charset=utf-8'],
    ['/src/hud.js', 'text/javascript; charset=utf-8'],
    ['/vendor/three.module.min.js', 'text/javascript; charset=utf-8'],
  ];

  for (const [path, type] of wanted) {
    try {
      const response = await fetch(BASE + path);
      const contentType = response.headers.get('content-type') ?? '';
      if (response.ok && contentType === type) ok('serve', `${path} 200 ${contentType}`);
      else fail('serve', `${path} -> ${response.status} ${contentType}`);
    } catch (error) {
      fail('serve', `${path} -> ${error.message}`);
    }
  }
} finally {
  server.kill();
}

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'verification.json'), `${JSON.stringify(results, null, 2)}\n`);

const counted = (group) => results[group].filter((entry) => entry.ok).length;
console.log(
  [
    `syntax    ${counted('syntax')}/${results.syntax.length}`,
    `dom       ${counted('dom')}/${results.dom.length}`,
    `offline   ${counted('offline')}/${results.offline.length}`,
    `serve     ${counted('serve')}/${results.serve.length}`,
    results.pass ? 'PASS' : 'FAIL',
  ].join('\n'),
);
for (const group of ['syntax', 'dom', 'offline', 'serve']) {
  for (const entry of results[group]) if (!entry.ok) console.log(`  ${group}: ${entry.message}`);
}

process.exitCode = results.pass ? 0 : 1;
