// Captures the four staged SKYHOLD screenshots with a real desktop Chrome, driven over the
// DevTools protocol. Chrome runs headed (--app), not headless: this PC chokes on headless
// rendering. A tiny static server is started for the run and both processes are cleaned up.
//
//   node tools/capture.mjs            (writes screenshots/*.png and out/browser-report.json)
//
// Set CHROME_PATH if Chrome lives somewhere other than the usual Windows install path.

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const ROOT = resolve(import.meta.dirname, '..');
const SHOT_DIR = join(ROOT, 'screenshots');
const OUT_DIR = join(ROOT, 'out');
const PROFILE = join(ROOT, '.tmp-chrome-profile');
const SERVE_PORT = 8137;
const DEBUG_PORT = 9333;
const BASE = `http://127.0.0.1:${SERVE_PORT}/`;

const CHROME =
  process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const SHOTS = [
  { file: '01-title.png', scene: 'title' },
  { file: '02-cave-sunstone.png', scene: 'cave' },
  { file: '03-bridge.png', scene: 'bridge' },
  { file: '04-warning.png', scene: 'warning' },
];

class Session {
  constructor(url) {
    this.url = url;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = [];
  }

  async open() {
    this.ws = new WebSocket(this.url);
    await new Promise((resolveOpen, rejectOpen) => {
      this.ws.addEventListener('open', resolveOpen, { once: true });
      this.ws.addEventListener('error', () => rejectOpen(new Error('could not open CDP socket')), {
        once: true,
      });
    });
    this.ws.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve: done, reject: fail } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) fail(new Error(message.error.message));
        else done(message.result);
        return;
      }
      for (const listener of this.listeners) listener(message);
    });
  }

  send(method, params = {}) {
    const id = this.nextId;
    this.nextId += 1;
    return new Promise((done, fail) => {
      this.pending.set(id, { resolve: done, reject: fail });
      this.ws.send(JSON.stringify({ id, method, params }));
      const timer = setTimeout(() => {
        if (this.pending.delete(id)) fail(new Error(`${method} timed out`));
      }, 20000);
      timer.unref?.();
    });
  }

  on(listener) {
    this.listeners.push(listener);
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // already gone
    }
  }
}

async function httpOk(url) {
  try {
    const response = await fetch(url);
    return response.ok;
  } catch {
    return false;
  }
}

async function waitForHttp(url, timeout = 15000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await httpOk(url)) return;
    await sleep(120);
  }
  throw new Error(`no server answering on ${url}`);
}

// A previous run's Chrome can still own the debug port for a moment after it closes.
async function waitForHttpGone(url, timeout = 20000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (!(await httpOk(url))) return;
    await sleep(250);
  }
  throw new Error(`${url} is still in use by another Chrome`);
}

async function main() {
  if (!existsSync(CHROME)) throw new Error(`Chrome not found at ${CHROME}`);

  mkdirSync(SHOT_DIR, { recursive: true });
  mkdirSync(OUT_DIR, { recursive: true });
  await waitForHttpGone(`http://127.0.0.1:${DEBUG_PORT}/json/version`);
  try {
    rmSync(PROFILE, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  } catch {
    // a stale profile is harmless; Chrome will reuse or clean it
  }

  const serverLog = [];
  const server = spawn(process.execPath, [join(ROOT, 'serve.mjs'), '--port', String(SERVE_PORT)], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', (chunk) => serverLog.push(String(chunk)));
  server.stderr.on('data', (chunk) => serverLog.push(String(chunk)));

  let chrome = null;
  let session = null;
  const consoleErrors = [];
  const shots = [];
  const titleCheck = { attempted: false };

  try {
    await waitForHttp(BASE);

    chrome = spawn(
      CHROME,
      [
        `--remote-debugging-port=${DEBUG_PORT}`,
        `--user-data-dir=${PROFILE}`,
        `--app=${BASE}?scene=title`,
        '--window-size=1320,900',
        '--window-position=20,20',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-background-networking',
        '--disable-sync',
        '--disable-features=Translate,MediaRouter',
        '--force-device-scale-factor=1',
      ],
      { stdio: 'ignore' },
    );

    let target = null;
    const deadline = Date.now() + 25000;
    while (!target && Date.now() < deadline) {
      await sleep(200);
      try {
        const list = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
        target = list.find((entry) => entry.type === 'page' && entry.webSocketDebuggerUrl);
      } catch {
        // Chrome is still starting
      }
    }
    if (!target) throw new Error('Chrome never offered a debuggable page');
    if (chrome.exitCode !== null) throw new Error('Chrome exited while starting');

    session = new Session(target.webSocketDebuggerUrl);
    await session.open();
    await session.send('Page.enable');
    await session.send('Runtime.enable');
    await session.send('Log.enable');
    await session.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });

    session.on((message) => {
      if (message.method === 'Runtime.exceptionThrown') {
        const details = message.params?.exceptionDetails;
        consoleErrors.push(
          `uncaught: ${details?.exception?.description ?? details?.text ?? 'unknown exception'}`,
        );
      } else if (message.method === 'Runtime.consoleAPICalled' && message.params?.type === 'error') {
        consoleErrors.push(
          `console.error: ${(message.params.args ?? [])
            .map((arg) => arg.value ?? arg.description ?? '')
            .join(' ')}`,
        );
      } else if (message.method === 'Log.entryAdded' && message.params?.entry?.level === 'error') {
        consoleErrors.push(`log: ${message.params.entry.text ?? ''}`);
      }
    });

    const evaluate = async (expression) => {
      const result = await session.send('Runtime.evaluate', {
        expression,
        returnByValue: true,
        awaitPromise: true,
      });
      if (result.exceptionDetails) {
        throw new Error(result.exceptionDetails.text ?? 'evaluation failed');
      }
      return result.result?.value;
    };

    const waitForReady = async (scene) => {
      const deadline = Date.now() + 20000;
      while (Date.now() < deadline) {
        try {
          const ready = await evaluate(
            `Boolean(window.__skyhold && window.__skyhold.frames > 12 && window.__shotScene === ${JSON.stringify(scene)})`,
          );
          if (ready) return;
        } catch {
          // the old page is being torn down
        }
        await sleep(150);
      }
      throw new Error(`scene "${scene}" never became ready`);
    };

    for (const shot of SHOTS) {
      console.log(`navigating to ${shot.scene}`);
      await session.send('Page.navigate', { url: `${BASE}?scene=${shot.scene}` });
      try {
        await waitForReady(shot.scene);
      } catch {
        // A single reload usually clears a stalled first paint on this machine.
        console.log(`retrying ${shot.scene}`);
        await session.send('Page.reload', { ignoreCache: true });
        await waitForReady(shot.scene);
      }
      await sleep(650); // let the clouds drift a touch and CSS pulses settle
      const capture = await session.send('Page.captureScreenshot', {
        format: 'png',
        fromSurface: true,
        captureBeyondViewport: false,
      });
      const file = join(SHOT_DIR, shot.file);
      writeFileSync(file, Buffer.from(capture.data, 'base64'));
      shots.push({ scene: shot.scene, file: `screenshots/${shot.file}` });
      console.log(`captured ${shot.file}`);
    }

    // Press Play for real in the browser and confirm the title screen hands over to the run.
    await session.send('Page.navigate', { url: `${BASE}?scene=title` });
    await waitForReady('title');
    titleCheck.attempted = true;
    titleCheck.before = await evaluate(
      'JSON.stringify({ hidden: document.getElementById("title").hidden, started: window.__skyhold.started, titleClass: document.body.classList.contains("is-title") })',
    );
    await evaluate('document.querySelector("[data-play]").click()');
    await sleep(500);
    titleCheck.after = await evaluate(
      'JSON.stringify({ hidden: document.getElementById("title").hidden, started: window.__skyhold.started, titleClass: document.body.classList.contains("is-title"), audio: Boolean(window.__skyhold.sfx.ctx), frames: window.__skyhold.frames })',
    );
    titleCheck.afterParsed = JSON.parse(titleCheck.after);
    titleCheck.pass =
      titleCheck.afterParsed.hidden === true &&
      titleCheck.afterParsed.started === true &&
      titleCheck.afterParsed.titleClass === false &&
      titleCheck.afterParsed.audio === true;

  } finally {
    if (session) {
      try {
        await session.send('Browser.close');
      } catch {
        // closing anyway
      }
      session.close();
    }
    chrome?.kill();
    server.kill();
    if (chrome) {
      await Promise.race([new Promise((done) => chrome.once('exit', done)), sleep(4000)]);
    }
    try {
      rmSync(PROFILE, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 });
    } catch (error) {
      console.warn(`profile cleanup skipped: ${error.message}`);
    }
  }

  const pngSizes = {};
  for (const shot of shots) {
    const file = join(ROOT, shot.file);
    const buffer = await import('node:fs').then((fs) => fs.readFileSync(file));
    pngSizes[shot.file] = {
      bytes: buffer.length,
      width: buffer.readUInt32BE(16),
      height: buffer.readUInt32BE(20),
    };
  }

  const report = {
    browser: 'Google Chrome (headed, --app window, CDP screenshots)',
    viewport: '1280x800',
    capturedAt: new Date().toISOString(),
    titleCheck,
    consoleErrors,
    shots: shots.map((shot) => ({ ...shot, ...pngSizes[shot.file] })),
  };
  writeFileSync(join(OUT_DIR, 'browser-report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ titleCheck, consoleErrors, shots: report.shots }, null, 2));

  if (consoleErrors.length > 0) throw new Error('browser reported console errors');
  if (!titleCheck.pass) throw new Error('title screen did not hand over to the run');
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exitCode = 1;
});
