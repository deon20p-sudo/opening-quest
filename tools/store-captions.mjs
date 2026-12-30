// Turns raw app screenshots into store screenshots: a headline and subline on top,
// the screenshot in a rounded phone frame below, on a dark background with an orange glow.
//   node tools/store-captions.mjs <rawdir> <outdir>
// The output has the same pixel size as the raw screenshots.
import { spawn } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';

const raw = resolve(process.argv[2] || 'store/screenshots/raw/phone');
const out = resolve(process.argv[3] || 'store/screenshots/phone');
mkdirSync(out, { recursive: true });

const CAPTIONS = {
  '1-home': ['Master chess openings', '52 openings · 10 levels each · free'],
  '2-watch': ['Watch openings win', 'A video for every opening and variation'],
  '3-variations': ['202 named variations', 'Najdorf, Marshall, Winawer and more'],
  '4-level-game': ['Prove it against bots', 'Play the book, then win the game'],
  '5-bots': ['Bots up to Stockfish', '9 opponents from 400 to full strength'],
  '6-review': ['Stockfish game analysis', 'Import Chess.com games, find your mistakes'],
  '7-boards': ['Your board, your pieces', '9 boards · 7 piece sets'],
  '8-light-mode': ['Dark or light mode', 'Works offline · no ads · no account'],
};

const pngSize = (buf) => ({ w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) });
const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
const proc = spawn(chrome, ['--headless=new', '--remote-debugging-port=9334', `--user-data-dir=${resolve('build/caption-profile')}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, id = 0;
const pending = new Map();
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res: res, rej: (e) => rej(new Error(method + ': ' + e.message)) }); ws.send(JSON.stringify({ id: i, method, params })); });

function page(img, w, h, [title, sub]) {
  const W = w, H = h; // one CSS px per image px
  const shotW = W * 0.74, shotH = shotW * (h / w);
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    @import url('https://fonts.googleapis.com/css2?family=Noto+Serif:wght@700&family=Inter:wght@500;600&display=block');
    html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden}
    body{background:radial-gradient(120% 60% at 50% 0%, #4a2a12 0%, #21201d 55%, #171614 100%);color:#f3f0ea;font-family:Inter,system-ui,sans-serif;text-align:center}
    .glow{position:absolute;left:50%;top:${H * 0.62}px;width:${W * 1.2}px;height:${W * 1.2}px;transform:translate(-50%,-50%);background:radial-gradient(circle,rgba(224,115,31,.35),transparent 60%)}
    h1{font:700 ${W * 0.088}px/1.12 'Noto Serif',Georgia,serif;margin:${H * 0.055}px ${W * 0.07}px 0;letter-spacing:-.3px}
    p{font-weight:600;font-size:${W * 0.045}px;color:#e0731f;margin:${H * 0.012}px ${W * 0.07}px 0}
    .phone{position:absolute;left:50%;top:${H * 0.2}px;transform:translateX(-50%);width:${shotW}px;height:${shotH}px;border-radius:${W * 0.06}px;padding:${W * 0.018}px;background:#0c0c0b;box-shadow:0 0 0 ${W * 0.004}px #3a3732, 0 ${W * 0.08}px ${W * 0.16}px rgba(0,0,0,.6)}
    .phone img{width:100%;height:100%;display:block;border-radius:${W * 0.045}px;object-fit:cover;object-position:top}
  </style></head><body><div class="glow"></div><h1>${title}</h1><p>${sub}</p>
    <div class="phone"><img src="data:image/png;base64,${img.toString('base64')}"></div></body></html>`;
}

try {
  let target;
  for (let i = 0; i < 40 && !target; i++) { await sleep(250); try { target = (await (await fetch('http://127.0.0.1:9334/json/list')).json()).find((t) => t.type === 'page'); } catch { /* starting */ } }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); } };
  await new Promise((r) => { ws.onopen = r; });
  await send('Page.enable');
  for (const f of readdirSync(raw).filter((x) => x.endsWith('.png')).sort()) {
    const name = f.replace(/\.png$/, '');
    const cap = CAPTIONS[name];
    if (!cap) { console.warn('no caption for', name); continue; }
    const img = readFileSync(join(raw, f));
    const { w, h } = pngSize(img);
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    const tmp = resolve('build', `caption-${name}.html`);
    writeFileSync(tmp, page(img, w, h, cap));
    await send('Page.navigate', { url: 'file:///' + tmp.split(String.fromCharCode(92)).join('/') });
    await sleep(2500); // page + fonts
    const r = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(out, f), Buffer.from(r.data, 'base64'));
    console.log('saved', join(out, f));
  }
} finally {
  try { ws && ws.close(); } catch { /* ignore */ }
  proc.kill();
}
