#!/usr/bin/env node
/**
 * Capture a poster image of every AxioByte experience.
 *
 * The experiences are WebGL scenes, so a card that links to one has nothing to
 * show until the reader has already clicked. This script opens each mounted
 * experience in headless Chrome, hides its interface so only the 3D scene is
 * left, and saves one frame to public/assets/images/axiobyte/<domain>-<concept>.webp.
 * The posters ARE committed: they are small, and the site must build in CI
 * without a browser.
 *
 *   npm run axiobyte            mount the pinned experiences first
 *   npm run axiobyte:posters    then capture them
 *
 * Run it again after bumping the pin in axiobyte.json. A missing poster is not
 * an error anywhere — the cards fall back to a drawn placeholder — so a new
 * experience never blocks a build; it just looks plainer until this is re-run.
 *
 * No dependencies: it speaks the DevTools protocol over Node's own WebSocket
 * (Node >= 22). Chrome is found on the usual paths, or set CHROME_PATH.
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MOUNT = join(ROOT, 'public', 'axiobyte');
const OUT = join(ROOT, 'public', 'assets', 'images', 'axiobyte');
const WIDTH = 1280;
const HEIGHT = 800;

function fail(message, fix) {
  console.error(`capture-axiobyte-posters: ${message}${fix ? `\n  fix: ${fix}` : ''}`);
  process.exit(1);
}

if (typeof WebSocket === 'undefined') fail('this script needs Node 22 or newer (global WebSocket).');
if (!existsSync(join(MOUNT, 'manifest.json'))) {
  fail('public/axiobyte/manifest.json is missing.', 'npm run axiobyte');
}

const chrome = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].find((p) => p && existsSync(p));
if (!chrome) fail('no Chrome or Chromium found.', 'set CHROME_PATH to the browser binary');

const manifest = JSON.parse(readFileSync(join(MOUNT, 'manifest.json'), 'utf8'));
const experiences = manifest.domains.flatMap((d) => d.experiences);

/* ── a static server for the mounted experiences ─────────────────────────── */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (!path.startsWith('/axiobyte/')) return res.writeHead(404).end();
  let file = normalize(join(MOUNT, path.slice('/axiobyte/'.length)));
  if (!file.startsWith(MOUNT)) return res.writeHead(403).end();
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

/* ── a private headless Chrome ───────────────────────────────────────────── */

const debugPort = 9400 + Math.floor(Math.random() * 400);
const profile = mkdtempSync(join(tmpdir(), 'axiobyte-posters-'));
const proc = spawn(
  chrome,
  [
    '--headless=new',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    '--mute-audio',
    // Headless Chrome has no GPU; SwiftShader renders WebGL2 in software.
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function cleanup() {
  try { proc.kill(); } catch { /* already gone */ }
  server.close();
  await sleep(200);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
}

try {
  let wsUrl;
  for (let i = 0; i < 100 && !wsUrl; i++) {
    try {
      wsUrl = (await (await fetch(`http://127.0.0.1:${debugPort}/json/version`)).json()).webSocketDebuggerUrl;
    } catch {
      await sleep(100);
    }
  }
  if (!wsUrl) throw new Error('Chrome did not expose a debugging endpoint');

  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', rej, { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  const waiters = new Set();
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve: ok, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(msg.error.message)) : ok(msg.result);
    } else if (msg.method) {
      for (const w of waiters) w(msg);
    }
  });
  const send = (method, params = {}, sessionId) =>
    new Promise((ok, reject) => {
      const id = nextId++;
      pending.set(id, { resolve: ok, reject });
      ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });

  mkdirSync(OUT, { recursive: true });

  for (const e of experiences) {
    const name = e.path.replace(/\/$/, '').replace(/\//g, '-');
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const s = (m, p) => send(m, p, sessionId);
    await s('Page.enable');
    await s('Runtime.enable');
    await s('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });

    const loaded = new Promise((ok) => {
      const w = (msg) => {
        if (msg.sessionId === sessionId && msg.method === 'Page.loadEventFired') {
          waiters.delete(w);
          ok();
        }
      };
      waiters.add(w);
    });
    await s('Page.navigate', { url: `${base}/axiobyte/${e.path}` });
    await loaded;

    // Leave only the scene: every panel is a sibling of #viewport inside the app.
    await s('Runtime.evaluate', {
      expression: `(() => {
        const st = document.createElement('style');
        st.textContent = '.app > :not(#viewport) { display: none !important; }';
        document.head.appendChild(st);
      })()`,
    });
    // Software rendering is slow to its first frame, and the camera eases in.
    await sleep(5000);

    const { result } = await s('Runtime.evaluate', {
      expression: `!!document.querySelector('#viewport canvas') && !document.querySelector('#fallback')?.offsetParent`,
      returnByValue: true,
    });
    if (!result.value) {
      console.warn(`  skipped ${e.path} — the scene did not render`);
      await send('Target.closeTarget', { targetId });
      continue;
    }

    const { data } = await s('Page.captureScreenshot', { format: 'webp', quality: 82 });
    const file = join(OUT, `${name}.webp`);
    writeFileSync(file, Buffer.from(data, 'base64'));
    console.log(`  ${name}.webp  ${(statSync(file).size / 1024).toFixed(0)} KB`);
    await send('Target.closeTarget', { targetId });
  }

  try { await send('Browser.close'); } catch { /* already gone */ }
  ws.close();
  console.log(`captured ${experiences.length} posters for AxioByte ${manifest.version} → public/assets/images/axiobyte/`);
} catch (err) {
  await cleanup();
  fail(err.message);
}
await cleanup();
