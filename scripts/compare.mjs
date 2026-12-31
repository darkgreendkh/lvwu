// Takes the same pictures as last time and tells which ones have changed: `npm run pictures [scene ...]`.
// `npm run pictures -- --keep [scene ...]` makes today's pictures the ones to compare with (tests/pictures).
// Starts the page by itself; if it is already running somewhere, say where: PAGE=http://localhost:5173.
// Uses the Chrome or Edge on this computer, or the one named in BROWSER, with a graphics card; nothing is sent anywhere.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PAGE = process.env.PAGE?.replace(/\/$/, '') ?? 'http://localhost:5197'; const OUT = 'build/compare'; const KEPT = 'tests/pictures'; const WIDTH = 640;
/** Brightness steps (of 255) by which a picture may differ on average, and the share of clearly different pixels: ducks, birds and leaves are never quite where they were. */
const MEAN = 2.5; const SHARE = 0.02;
const ALL = ['lakeside', 'deck', 'living', 'kitchen', 'stairs', 'bedroom', 'study', 'bath', 'terrace', 'north', 'glasshouse', 'arbour', 'porch', 'west', 'bed-west', 'tea', 'spring', 'court', 'hall', 'yard', 'yard-over'];
const FEW = ['lakeside', 'living', 'study', 'terrace', 'court', 'yard'];

const args = process.argv.slice(2); const keep = args.includes('--keep'); const asked = args.filter((a) => !a.startsWith('--'));
const scenes = Object.keys(JSON.parse(readFileSync('layout/scenes.json', 'utf8'))).filter((s) => !asked.length || asked.includes(s));
if (!scenes.length) { console.error(`No such scene: ${asked.join(', ')}`); process.exit(1); }
const browser = [process.env.BROWSER, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find((p) => p && existsSync(p));
if (!browser) { console.error('No Chrome or Edge found; set BROWSER to its path.'); process.exit(1); }

const profile = mkdtempSync(join(tmpdir(), 'lvwu-'));
let complaint = '';
const server = process.env.PAGE ? null : spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', '5197', '--strictPort'], { stdio: ['ignore', 'ignore', 'pipe'] });
server?.stderr.on('data', (d) => { complaint += d; });
const page = spawn(browser, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--mute-audio', '--force_high_performance_gpu', '--window-size=1280,720', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let socket; let failed = 0;
try {
  const address = await new Promise((resolve, reject) => {
    let said = ''; const late = setTimeout(() => reject(new Error('The browser did not start')), 20000);
    page.stderr.on('data', (d) => { said += d; const m = /ws:\/\/[^/]+/.exec(said); if (m) { clearTimeout(late); resolve(m[0].replace('ws', 'http')); } });
  });
  for (let i = 0; ; i++) {
    try { if ((await fetch(`${PAGE}/`)).ok) break; } catch { if (i > 60 || server?.exitCode) throw new Error(`The page did not start. ${complaint}`); }
    await wait(250);
  }
  const tab = (await (await fetch(`${address}/json`)).json()).find((t) => t.type === 'page');
  socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let last = 0; const waiting = new Map();
  socket.onmessage = ({ data }) => { const m = JSON.parse(data); const w = waiting.get(m.id); if (!w) return; waiting.delete(m.id); if (m.error) w.reject(new Error(m.error.message)); else w.resolve(m.result); };
  const send = (method, params = {}) => new Promise((resolve, reject) => { waiting.set(++last, { resolve, reject }); socket.send(JSON.stringify({ id: last, method, params })); });
  const run = async (expression) => { const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text); return result.value; };

  /** In the page: the picture, how far it is from the kept one, and where. */
  const look = async (view, kept) => {
    const load = (src) => new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = src; });
    // Four dots by four become one: grain from packing the kept pictures evens out.
    const paint = (i, k = 4) => { const c = document.createElement('canvas'); c.width = i.width / k; c.height = i.height / k; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, c.width, c.height); return { c, g, d: g.getImageData(0, 0, c.width, c.height) }; };
    const taken = await load(window.__lvwu.shot(view, 0, kept.width)); const now = paint(taken); const picture = paint(taken, 1).c.toDataURL('image/webp', 0.9);
    if (!kept.url) return { picture };
    const was = paint(await load(kept.url)); let sum = 0; let far = 0; const n = now.d.data.length / 4;
    for (let i = 0; i < n * 4; i += 4) {
      const off = (Math.abs(now.d.data[i] - was.d.data[i]) + Math.abs(now.d.data[i + 1] - was.d.data[i + 1]) + Math.abs(now.d.data[i + 2] - was.d.data[i + 2])) / 3;
      sum += off; if (off > 16) far++;
      const shade = Math.min(255, off * 5); now.d.data[i] = shade; now.d.data[i + 1] = shade * 0.6; now.d.data[i + 2] = 0;
    }
    now.g.putImageData(now.d, 0, 0);
    return { picture, difference: now.c.toDataURL('image/webp', 0.8), mean: sum / n, share: far / n };
  };

  rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true }); mkdirSync(KEPT, { recursive: true });
  const rows = []; let started = false;
  for (const scene of scenes) {
    const [season, kind, time = 'day'] = scene.split('-'); const weather = kind === 'clear' ? 'clear' : 'wet';
    if (!started) {
      await send('Page.navigate', { url: `${PAGE}/?debug=1&quality=high&season=${season}&weather=${weather}&time=${time}` }); started = true; await wait(1000);
      await run('(async () => { while (!window.__lvwu) await new Promise((r) => setTimeout(r, 200)); })()');
    } else await run(`__lvwu.pick('${season}', '${weather}', '${time}')`);
    if (await run('__lvwu.world.sceneId') !== scene) throw new Error(`${scene} did not come up`);
    // Reflections are taken a side at a time.
    await run('(async () => { for (let i = 0; i < 90; i++) await new Promise(requestAnimationFrame); })()');
    for (const view of scene === 'summer-clear' || scene === 'summer-clear-night' ? ALL : FEW) {
      const name = `${scene}-${view}`; const file = `${KEPT}/${name}.webp`; const known = !keep && existsSync(file);
      const r = await run(`(${look})('${view}', ${JSON.stringify({ width: WIDTH, url: known ? `/${file}` : null })})`);
      const save = (to, url) => writeFileSync(to, Buffer.from(url.split(',')[1], 'base64'));
      if (keep) { save(file, r.picture); continue; }
      save(`${OUT}/${name}.webp`, r.picture);
      if (!known) { console.log(`new      ${name}`); continue; }
      save(`${OUT}/${name}-off.webp`, r.difference);
      const changed = r.mean > MEAN || r.share > SHARE; if (changed) failed++;
      if (changed) console.log(`changed  ${name}  mean ${r.mean.toFixed(1)}  pixels ${(r.share * 100).toFixed(1)}%`);
      rows.push({ name, changed, ...r });
    }
    console.log(`${scene} done`);
  }
  if (rows.length) {
    rows.sort((a, b) => b.mean - a.mean);
    writeFileSync(`${OUT}/index.html`, `<!doctype html><meta charset="utf-8"><title>画面比对</title><style>body{font:14px system-ui;background:#222;color:#eee}img{width:32%;image-rendering:auto}h2{font-size:15px;margin:18px 0 4px}</style><h1>画面比对：原来　现在　差别</h1>${rows.map((r) => `<h2>${r.changed ? '● ' : ''}${r.name}　平均差 ${r.mean.toFixed(2)}，明显不同 ${(r.share * 100).toFixed(1)}%</h2><img src="../../${KEPT}/${r.name}.webp"> <img src="${r.name}.webp"> <img src="${r.name}-off.webp">`).join('')}`);
    console.log(`${failed} of ${rows.length} pictures have changed; see ${OUT}/index.html`);
  }
} finally {
  socket?.close(); page.kill(); server?.kill();
  // The browser's helpers hold on to their files for a moment after it is gone. If it is not tried again, about 150 MB may stay behind, and the system does not clear them.
  for (let i = 0; ; i++) {
    try { rmSync(profile, { recursive: true, force: true }); break; } catch (e) { if (i === 50) { console.error(`Please delete ${profile} yourself (${e.code}).`); break; } }
    await wait(200);
  }
}
process.exit(failed ? 1 : 0);
