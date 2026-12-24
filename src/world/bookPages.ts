import type { Page } from './notes';

/** The picture of a page: how it is laid out, and how many dots each unit of that gets. */
const SIZE = [724, 1051] as const; const SHARP = 1.6;
export interface Print { /** Written by hand on ruled paper, or set in type. */ hand: boolean }
const HAND = '"KaiTi", "STKaiti", "Kaiti SC", "楷体", "FangSong", serif'; const TYPE = '"Songti SC", "STSong", "SimSun", "宋体", "Noto Serif CJK SC", serif';
/** Distance between lines, and where the first stands. */
const LINE = 58; const TOP = 150;

/** `ahead`: off the main thread, bottom up, as the graphics card wants a bitmap. */
export function pagePicture(page: Page | null, n: number, print: Print, ahead: true): OffscreenCanvas;
export function pagePicture(page: Page | null, n: number, print: Print, ahead?: false): HTMLCanvasElement;
export function pagePicture(page: Page | null, n: number, print: Print, ahead = false): HTMLCanvasElement | OffscreenCanvas {
  const wide = Math.round(SIZE[0] * SHARP); const high = Math.round(SIZE[1] * SHARP); const canvas = ahead ? new OffscreenCanvas(wide, high) : Object.assign(document.createElement('canvas'), { width: wide, height: high });
  const c = canvas.getContext('2d', { willReadFrequently: ahead }) as CanvasRenderingContext2D; c.setTransform(SHARP, 0, 0, ahead ? -SHARP : SHARP, 0, ahead ? high : 0);
  const [w, h] = SIZE; let s = (n + 3) * 97 + 13; const r = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  c.fillStyle = print.hand ? '#f3ead6' : '#f1ebdd'; c.fillRect(0, 0, w, h);
  // Paper is a felt of fibres, a little cloudy, browner toward its edges, with a fleck here and there.
  for (let i = 0; i < 70; i++) { const x = r() * w; const y = r() * h; const a = 60 + r() * 170; const g = c.createRadialGradient(x, y, 0, x, y, a); const dark = r() < 0.5; g.addColorStop(0, dark ? 'rgba(150,118,70,.030)' : 'rgba(255,252,240,.055)'); g.addColorStop(1, 'rgba(255,250,235,0)'); c.fillStyle = g; c.fillRect(x - a, y - a, a * 2, a * 2); }
  c.lineWidth = 0.5; for (let i = 0; i < 1500; i++) { const x = r() * w; const y = r() * h; const a = r() * 6.3; const l = 2 + r() * 7; c.strokeStyle = r() < 0.6 ? `rgba(120,92,52,${0.03 + 0.07 * r()})` : `rgba(255,254,246,${0.10 + 0.2 * r()})`; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + r() * 2, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke(); }
  for (let i = 0; i < 7; i++) { c.fillStyle = `rgba(140,96,48,${0.05 + 0.09 * r()})`; c.beginPath(); c.arc(r() * w, r() * h, 0.6 + r() * 1.7, 0, 7); c.fill(); }
  for (const [x0, y0, x1, y1] of [[0, 0, 0, 46], [0, h, 0, h - 60], [0, 0, 34, 0], [w, 0, w - 34, 0]]) { const g = c.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, 'rgba(150,108,56,.13)'); g.addColorStop(1, 'rgba(150,108,56,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); }
  if (page) (print.hand ? written : printed)(c, page, n, r);
  return canvas;
}

/** Breaks text into rows no wider than `wide`: no stop or comma at the head of one. */
function rows(c: CanvasRenderingContext2D, text: string, wide: number, indent = 0): string[] {
  const all: string[] = []; let row = ''; for (const ch of text) { if (c.measureText(row + ch).width > wide - (all.length ? 0 : indent) && !'，。、；：！？”'.includes(ch)) { all.push(row); row = ''; } row += ch; } all.push(row); return all;
}

/** With a fountain pen, on faint rules: no two characters stand quite alike, and the ink runs paler until the pen is dipped again. */
function written(c: CanvasRenderingContext2D, page: Page, n: number, r: () => number): void {
  const [w, h] = SIZE; const right = n % 2 === 1; const x0 = right ? 96 : 70; const wide = w - 166; let ink = 1;
  const write = (text: string, x: number, y: number, size: number): void => {
    c.font = `${size}px ${HAND}`; let wander = 0;
    for (const ch of text) {
      const wd = c.measureText(ch).width; wander = wander * 0.85 + (r() - 0.5) * 1.3; ink = ink < 0.66 ? 1 : ink - 0.004 - 0.008 * r(); c.save(); c.translate(x + wd / 2, y + wander - size * 0.35); c.rotate((r() - 0.5) * 0.055); const k = 1 + (r() - 0.5) * 0.06; c.scale(k, k); c.textAlign = 'center';
      c.fillStyle = `rgba(${38 + 10 * r()},${40 + 8 * r()},${62 + 10 * r()},${0.93 * ink})`; c.fillText(ch, 0, size * 0.35); if (r() < 0.5) { c.globalAlpha = 0.35; c.fillText(ch, 0.5, size * 0.35 + 0.4); } c.restore(); x += wd + (r() - 0.5) * 1.4;
    }
  };
  if (n) { c.lineWidth = 0.9; for (let y = TOP + 16; y < h - 86; y += LINE) { c.strokeStyle = 'rgba(112,132,140,.24)'; c.beginPath(); c.moveTo(46, y); c.lineTo(w - 46, y); c.stroke(); } }
  let y = TOP;
  if (page.title) { if (!n) { c.font = `68px ${HAND}`; write(page.title, w / 2 - c.measureText(page.title).width / 2, 214, 68); y = 304; } else { write(page.title, x0, y, 45); y += LINE * 2; } }
  for (const line of page.text) {
    c.font = `35px ${HAND}`;
    if (!n) { write(line, w / 2 - c.measureText(line).width / 2, y, 35); y += LINE; continue; }
    for (const row of rows(c, line, wide)) { write(row, x0 + (r() - 0.5) * 5, y, 35); y += LINE; }
  }
  if (page.draw) drawing(c, page, y, r, 'rgba(62,56,50,');
  if (n) { c.fillStyle = 'rgba(96,88,76,.8)'; c.font = `22px ${HAND}`; c.textAlign = right ? 'right' : 'left'; c.fillText(String(n), right ? w - 66 : 66, h - 46); }
}

/** Set in type, with a running head and numbered figures. */
function printed(c: CanvasRenderingContext2D, page: Page, n: number, r: () => number): void {
  const [w, h] = SIZE; const right = n % 2 === 1; const x0 = right ? 100 : 78; const wide = w - 178; const mid = x0 + wide / 2; let y = 168; const ink = 'rgba(34,31,28,.92)'; c.fillStyle = ink; c.strokeStyle = 'rgba(34,31,28,.6)'; c.lineWidth = 0.7;
  const set = (row: string, x: number, at: number, room: number): void => { const chars = [...row]; const gap = room ? (room - c.measureText(row).width) / Math.max(1, chars.length - 1) : 0; for (const ch of chars) { c.globalAlpha = 0.88 + 0.12 * r(); c.fillText(ch, x, at); c.strokeText(ch, x, at); x += c.measureText(ch).width + gap; } c.globalAlpha = 1; };
  if (!n) {
    c.textAlign = 'center'; c.font = `bold 58px ${TYPE}`; c.fillText(page.title ?? '', w / 2, 250); c.fillRect(w / 2 - 40, 286, 80, 1.6); c.font = `28px ${TYPE}`; page.text.forEach((t, i) => c.fillText(t, w / 2, 346 + i * 44)); c.textAlign = 'left'; if (page.draw) drawing(c, page, 440, r, 'rgba(46,40,34,');
    return;
  }
  c.font = `20px ${TYPE}`; c.fillStyle = 'rgba(60,54,46,.75)'; c.textAlign = right ? 'right' : 'left'; c.fillText('湖畔草木虫鱼', right ? x0 + wide : x0, 82); c.textAlign = 'left'; c.fillRect(x0, 94, wide, 0.9); c.fillStyle = ink;
  if (page.title) { c.font = `bold 40px ${TYPE}`; c.textAlign = 'center'; c.fillText(page.title, mid, y); c.textAlign = 'left'; y += 76; }
  c.font = `31px ${TYPE}`;
  for (const line of page.text) { const all = rows(c, line, wide, 62); all.forEach((row, i) => { set(row, x0 + (i ? 0 : 62), y, i < all.length - 1 ? wide - (i ? 0 : 62) : 0); y += 53; }); y += 8; }
  if (page.draw) { drawing(c, page, y, r, 'rgba(46,40,34,', 44); c.fillStyle = 'rgba(50,45,38,.85)'; c.font = `21px ${TYPE}`; c.textAlign = 'center'; c.fillText(`图 ${n}　${page.title ?? ''}`, mid, h - 112); }
  if (page.pressed) leaf(c, mid + 20, 640, r);
  c.font = `21px ${TYPE}`; c.fillStyle = 'rgba(50,45,38,.85)'; c.textAlign = 'center'; c.fillText(String(n), mid, h - 50); c.textAlign = 'left';
}

function drawing(c: CanvasRenderingContext2D, page: Page, y: number, r: () => number, tone: string, below = 0): void {
  const [w, h] = SIZE; const top = Math.max(y - 20, 420); const k = Math.min(1.15, (h - 110 - below - top) / 330); c.save(); c.translate(w / 2, (top + h - 90 - below) / 2); c.scale(k, k); colours(c, page.draw!, r, below ? 0.72 : 1); sketch(c, page.draw!, r, tone); c.restore();
}

type P = readonly (readonly [number, number])[];
/** Thin watercolour under the pencil: several weak coats that never end at quite the same place, and more colour where the wet edge dried. */
function colours(c: CanvasRenderingContext2D, what: NonNullable<Page['draw']>, r: () => number, strong: number): void {
  c.save(); c.globalCompositeOperation = 'multiply';
  const wash = (p: P, rgb: string, much = 0.5, loose = 7): void => {
    for (let coat = 0; coat < 5; coat++) {
      const q = p.map(([x, y]) => [x + (r() - 0.5) * loose, y + (r() - 0.5) * loose]); const n = q.length; const half = (i: number): number[] => [(q[i % n][0] + q[(i + 1) % n][0]) / 2, (q[i % n][1] + q[(i + 1) % n][1]) / 2];
      c.beginPath(); if (n === 4) q.forEach(([x, y]) => c.lineTo(x, y)); else { c.moveTo(half(n - 1)[0], half(n - 1)[1]); for (let i = 0; i < n; i++) { const h = half(i); c.quadraticCurveTo(q[i][0], q[i][1], h[0], h[1]); } } c.closePath();
      c.fillStyle = `rgba(${rgb},${much * 0.24 * strong})`; c.fill(); if (coat < 2) { c.strokeStyle = `rgba(${rgb},${much * 0.42 * strong})`; c.lineWidth = 1.6; c.stroke(); }
    }
    // Where a drop more water ran in.
    c.save(); c.clip(); for (let i = 0; i < 5; i++) { const [x, y] = p[Math.floor(r() * p.length)]; const a = 24 + r() * 50; const g = c.createRadialGradient(x, y, 0, x, y, a); g.addColorStop(0, `rgba(${rgb},${much * 0.5 * strong})`); g.addColorStop(1, `rgba(${rgb},0)`); c.fillStyle = g; c.fillRect(x - a, y - a, a * 2, a * 2); } c.restore();
  };
  const oval = (x: number, y: number, a: number, b: number, rgb: string, much = 0.5, loose = 6): void => wash(Array.from({ length: 12 }, (_, i) => [x + Math.cos(i * 0.5236) * a * 1.03, y + Math.sin(i * 0.5236) * b * 1.03] as const), rgb, much, loose);
  const pine = (x: number, y: number, t: number): void => wash([[x, y - t * 1.05], [x + t * 0.16, y - t * 0.6], [x + t * 0.36, y - 6], [x, y + 3], [x - t * 0.36, y - 6], [x - t * 0.16, y - t * 0.6]], '86,118,84', 0.62, 8);
  const lake = (y: number, h: number, much = 0.42): void => wash([[-256, y], [-120, y - 3], [30, y + 2], [180, y - 2], [252, y + 3], [240, y + h * 0.6], [120, y + h], [-40, y + h * 0.85], [-190, y + h]], '116,156,170', much, 10);
  const hills = (y: number): void => wash([[-255, y + 30], [-170, y - 8], [-70, y + 16], [40, y - 16], [150, y + 14], [252, y], [255, y + 44], [0, y + 48], [-255, y + 46]], '138,152,166', 0.40, 9);
  switch (what) {
    case 'house': wash([[-255, 34], [-150, -16], [-112, 0], [-112, 58], [-250, 60]], '150,166,150', 0.4); wash([[122, -24], [170, -4], [252, 26], [250, 60], [122, 58]], '150,166,150', 0.4); for (const [x, t] of [[-205, 110], [-168, 140], [178, 150], [212, 105]]) pine(x, 62, t); wash([[-112, -100], [121, -99], [120, 61], [-111, 61]], '196,146,92', 0.55, 4); for (const x of [-90, -30, 30]) for (const y of [-86, -8]) wash([[x + 1, y], [x + 50, y + 1], [x + 49, y + 56], [x, y + 55]], '238,186,92', 0.7, 4); wash([[-92, -160], [-66, -160], [-66, -101], [-92, -101]], '150,140,132', 0.6, 4); lake(72, 66); break;
    case 'duck': lake(34, 72); wash([[-120, 20], [-96, -14], [-30, -26], [40, -20], [70, -38], [104, -40], [104, 6], [60, 42], [-40, 44], [-100, 32]], '176,166,152', 0.5); wash([[60, 0], [66, -46], [104, -40], [106, 4], [88, 26]], '140,84,56', 0.65); wash([[68, -56], [72, -92], [98, -112], [126, -94], [120, -66], [100, -52]], '48,112,84', 0.9, 4); wash([[124, -92], [156, -84], [124, -76]], '222,170,60', 0.9, 3); wash([[-66, 4], [-20, -4], [20, 10], [-20, 24]], '72,104,150', 0.6, 4); break;
    case 'fern': for (const [x, lean, t] of [[-70, -0.3, 250], [30, 0.25, 290], [110, 0.6, 190]]) { const at = (u: number, o: number): readonly [number, number] => [x + lean * t * u * u + o, 150 - t * u]; wash([at(0.2, -8), at(0.4, -42), at(0.65, -40), at(0.9, -14), at(1, 0), at(0.9, 14), at(0.65, 40), at(0.4, 42), at(0.2, 8)], '128,158,84', 0.6, 9); } wash([[-154, 150], [-154, 60], [-138, 28], [-110, 34], [-112, 60], [-134, 62], [-144, 150]], '150,170,90', 0.6, 4); break;
    case 'fish': wash([[-220, -120], [-60, -140], [120, -130], [230, -70], [210, 60], [60, 130], [-120, 120], [-230, 20]], '136,176,176', 0.42, 18); for (const [x, y, k] of [[-120, -50, 1], [20, -88, 0.8], [90, 10, 1.1], [-40, 50, 0.9], [150, -60, 0.6]]) { wash([[x - 50 * k, y], [x - 20 * k, y - 17 * k], [x + 30 * k, y - 8 * k], [x + 70 * k, y], [x + 30 * k, y + 2], [x - 20 * k, y + 3]], '92,108,88', 0.8, 3); oval(x, y + 62 * k, 40 * k, 7 * k, '92,120,120', 0.4); } break;
    case 'cat': oval(6, 82, 140, 12, '120,110,120', 0.35); oval(0, 10, 128, 74, '196,150,98', 0.62); oval(-62, 30, 44, 34, '206,162,108', 0.5); for (const x of [10, 40, 70, 95]) wash([[x - 4, -58 + (x - 10) * 0.25], [x + 10, -56 + (x - 10) * 0.25], [x + 20, -34], [x + 15, -10], [x + 8, -30]], '110,76,48', 0.75, 3); wash([[-96, 0], [-103, -28], [-80, -12]], '216,150,130', 0.6, 3); break;
    case 'boat': hills(-92); lake(-20, 126, 0.46); wash([[-150, 0], [-40, 12], [70, 8], [170, -26], [110, 42], [0, 58], [-120, 44]], '178,84,58', 0.8, 4); wash([[-140, -1], [-40, -14], [70, -16], [160, -25], [70, 6], [-40, 10]], '188,142,92', 0.6, 4); break;
    case 'moon': wash([[-256, -150], [-60, -160], [140, -156], [256, -140], [254, -28], [150, -14], [40, -46], [-70, -12], [-170, -38], [-254, -4]], '92,108,146', 0.55, 12); hills(-30); lake(4, 130, 0.62); for (const [x, t] of [[-220, 60], [-190, 80], [160, 74], [200, 54], [226, 70]]) pine(x, 4, t); c.globalCompositeOperation = 'source-over'; { const g = c.createRadialGradient(52, -104, 26, 52, -104, 74); g.addColorStop(0, 'rgba(255,244,206,.55)'); g.addColorStop(1, 'rgba(255,244,206,0)'); c.fillStyle = g; c.fillRect(-30, -186, 164, 164); c.fillStyle = 'rgba(253,243,212,.96)'; c.beginPath(); c.arc(52, -104, 29, 0, 7); c.fill(); for (let i = 0; i < 9; i++) { c.fillStyle = 'rgba(253,243,212,.6)'; c.beginPath(); c.ellipse(52, 21 + i * 13, 32 - Math.abs(i - 2) * 3, 3.4, 0, 0, 7); c.fill(); } } break;
    case 'kettle': oval(60, 76, 190, 14, '150,130,110', 0.4); wash([[-70, 70], [-84, 40], [-72, -10], [-30, -36], [30, -36], [72, -10], [84, 40], [70, 70]], '92,124,136', 0.72, 5); wash([[-78, 18], [-108, -4], [-119, -34], [-98, -28], [-72, -4]], '92,124,136', 0.7, 4); wash([[128, 28], [159, 34], [190, 28], [184, 70], [134, 70]], '214,196,168', 0.7, 4); oval(159, 27, 27, 5, '150,94,40', 0.9, 2); break;
    case 'path': for (const [x, y, rgb] of [[-190, -90, '226,170,60'], [-120, -90, '214,140,56'], [-60, -96, '228,180,80'], [170, -110, '220,150,54'], [120, -90, '230,184,76'], [200, -60, '206,120,60']] as const) oval(x, y, 58 + r() * 20, 46 + r() * 14, rgb, 0.5, 22); wash([[-250, 20], [-40, 6], [20, -20], [60, -20], [100, 4], [250, 16], [250, 146], [-250, 148]], '216,176,92', 0.5, 14); wash([[-68, 150], [-38, 60], [30, 0], [14, -50], [32, -80], [48, -80], [52, -44], [88, 10], [80, 70], [90, 150]], '176,146,112', 0.5, 5); for (let i = 0; i < 26; i++) oval((r() - 0.5) * 460, 26 + r() * 116, 6, 4, ['206,110,44', '222,160,40', '176,84,50'][i % 3], 0.8, 3); break;
    case 'snow': wash([[-256, -150], [-60, -160], [140, -156], [256, -140], [252, -58], [40, -32], [-120, -54], [-252, -32]], '150,162,184', 0.5, 12); for (const [x, t] of [[-200, 100], [-160, 74], [150, 110], [196, 84]]) pine(x, -20, t); wash([[-250, 20], [-60, 0], [120, 10], [250, 0], [240, 60], [60, 40], [-120, 66], [-240, 60]], '176,196,216', 0.32, 14); for (let i = 0; i < 9; i++) { const u = i / 8; const k = 1.5 - 1.05 * u; oval(-40 + 90 * Math.sin(u * 2.2) + (i % 2 ? 9 : -9) * (1.6 - u), 144 - 150 * u, 7 * k, 17 * k, '120,146,184', 0.6, 2); } break;
  }
  c.restore();
}

/** A birch leaf that has lain between the pages for years: brown, thin at the edges, and a trace of it on the paper all round. */
function leaf(c: CanvasRenderingContext2D, x: number, y: number, r: () => number): void {
  c.save(); c.translate(x, y); c.rotate(-0.55); const right = Array.from({ length: 23 }, (_, i) => { const u = i / 22; const w = 118 * Math.sin(Math.PI * u ** 0.72) ** 0.86 * (1 - 0.22 * u); return [w + (i % 2 ? 7 : -3) * Math.min(1, w / 40) + (r() - 0.5) * 3, 165 - 340 * u]; });
  const edge = (): void => { c.beginPath(); c.moveTo(0, 165); for (const [a, b] of right) c.lineTo(a, b); for (const [a, b] of [...right].reverse()) c.lineTo(-a * 0.94, b + 3); c.closePath(); };
  // What the years drew into the paper, and the leaf's own shade.
  c.save(); c.shadowColor = 'rgba(150,104,52,.42)'; c.shadowBlur = 46; edge(); c.fillStyle = 'rgba(150,104,52,.35)'; c.fill(); c.shadowColor = 'rgba(40,24,10,.6)'; c.shadowBlur = 9; c.shadowOffsetX = 5; c.shadowOffsetY = 6; edge(); c.fillStyle = '#a06a33'; c.fill(); c.restore();
  c.save(); edge(); c.clip(); const g = c.createRadialGradient(0, 10, 10, 0, 0, 190); g.addColorStop(0, '#b98645'); g.addColorStop(0.55, '#a36c34'); g.addColorStop(1, '#774420'); c.fillStyle = g; c.fillRect(-150, -200, 300, 400);
  for (let i = 0; i < 90; i++) { const a = (r() - 0.5) * 230; const b = (r() - 0.5) * 340; const s = 6 + r() * 34; const q = c.createRadialGradient(a, b, 0, a, b, s); const rgb = r() < 0.5 ? '92,48,20' : '214,166,92'; q.addColorStop(0, `rgba(${rgb},.20)`); q.addColorStop(1, `rgba(${rgb},0)`); c.fillStyle = q; c.fillRect(a - s, b - s, s * 2, s * 2); }
  // Veins: raised, light on one side and dark on the other.
  for (const [dx, tone] of [[1.6, 'rgba(70,36,14,.55)'], [0, 'rgba(222,180,112,.85)']] as const) { c.strokeStyle = tone; c.lineCap = 'round'; for (const side of [-1, 1]) for (let i = 0; i < 8; i++) { const b = 118 - i * 34; const l = 122 - i * 6; c.lineWidth = 2.2 - i * 0.12; c.beginPath(); c.moveTo(dx, b + dx); c.quadraticCurveTo(side * l * 0.5 + dx, b - 26 + dx, side * l + dx, b - 74 + dx); c.stroke(); c.lineWidth = 0.7; for (let k = 1; k < 5; k++) { const u = k / 5; const ax = side * l * u; const ay = b - 26 * 2 * u * (1 - u) - 74 * u * u; c.beginPath(); c.moveTo(ax + dx, ay + dx); c.lineTo(ax + side * 5 + dx, ay + 26 + dx); c.stroke(); } } c.lineWidth = 3.6; c.beginPath(); c.moveTo(dx, 166); c.quadraticCurveTo(3 + dx, 0, dx, -170); c.stroke(); }
  c.restore(); c.strokeStyle = 'rgba(66,34,14,.8)'; c.lineWidth = 1.2; edge(); c.stroke(); c.strokeStyle = '#7d4d25'; c.lineWidth = 5; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, 164); c.quadraticCurveTo(4, 200, 20, 232); c.stroke(); c.restore();
}

/** Pencil drawings, in a box 520 x 330 round the middle: each line is drawn twice, never quite the same. */
function sketch(c: CanvasRenderingContext2D, what: NonNullable<Page['draw']>, r: () => number, tone: string): void {
  c.lineCap = 'round'; c.lineJoin = 'round';
  const line = (p: number[][], width = 2.4, closed = false): void => {
    for (let pass = 0; pass < 2; pass++) {
      c.strokeStyle = `${tone}${pass ? 0.35 : 0.72})`; c.lineWidth = width * (pass ? 0.7 : 1); c.beginPath();
      const q = p.map(([x, y]) => [x + (r() - 0.5) * 2.6, y + (r() - 0.5) * 2.6]); if (closed) q.push(q[0], q[1]);
      c.moveTo(q[0][0], q[0][1]);
      for (let i = 1; i < q.length - 1; i++) c.quadraticCurveTo(q[i][0], q[i][1], (q[i][0] + q[i + 1][0]) / 2, (q[i][1] + q[i + 1][1]) / 2);
      c.lineTo(q[q.length - 1][0], q[q.length - 1][1]); c.stroke();
    }
  };
  const straight = (...p: number[][]): void => { for (let i = 1; i < p.length; i++) line([p[i - 1], [(p[i - 1][0] + p[i][0]) / 2, (p[i - 1][1] + p[i][1]) / 2], p[i]]); };
  const oval = (x: number, y: number, a: number, b: number, from = 0, to = Math.PI * 2, width = 2.4): void => line(Array.from({ length: 19 }, (_, i) => { const t = from + ((to - from) * i) / 18; return [x + Math.cos(t) * a, y + Math.sin(t) * b]; }), width);
  const hatch = (x: number, y: number, a: number, b: number, n: number): void => { for (let i = 0; i < n; i++) { const u = x + (a * i) / n; line([[u, y], [u + b * 0.28, y - b * 0.5], [u + b * 0.5, y - b]], 1.1); } };
  const water = (y: number, n: number, wide = 230): void => { for (let i = 0; i < n; i++) { const x = (r() - 0.5) * wide * 1.6; const l = 20 + r() * 60; line([[x, y + i * 11], [x + l / 2, y + i * 11 - 3], [x + l, y + i * 11]], 1.4); } };
  const pine = (x: number, y: number, t: number): void => { line([[x, y], [x, y - t]], 1.6); for (let i = 0; i < 6; i++) { const u = i / 6; const b = t * 0.30 * (1 - u) + 5; line([[x - b, y - t * u * 0.85 - t * 0.1], [x, y - t * u * 0.85 - t * 0.22], [x + b, y - t * u * 0.85 - t * 0.1]], 1.5); } };
  switch (what) {
    case 'house':
      line([[-250, 30], [-190, 0], [-150, -14], [-112, -2]], 1.4); line([[122, -24], [170, -4], [250, 24]], 1.4); for (const [x, t] of [[-205, 110], [-168, 140], [178, 150], [212, 105]]) pine(x, 62, t);
      straight([-110, 60], [-110, -100], [120, -100], [120, 60], [-110, 60]); straight([-110, -22], [120, -22]); straight([-122, -100], [132, -100]); straight([40, -100], [40, -142], [100, -142], [100, -100]); straight([-92, -100], [-92, -160], [-66, -160], [-66, -100]);
      for (const x of [-90, -30, 30]) for (const y of [-86, -8]) straight([x, y], [x + 50, y], [x + 50, y + 56], [x, y + 56], [x, y]); line([[-78, -168], [-70, -188], [-88, -204], [-74, -224]], 1.5); straight([-140, 62], [150, 62]); water(92, 7); break;
    case 'duck':
      line([[-120, 20], [-96, -14], [-30, -26], [40, -20], [66, -50], [70, -92], [98, -112], [126, -94], [122, -66], [104, -40], [104, 6], [60, 44], [-40, 46], [-100, 34], [-120, 20]]); line([[124, -92], [156, -84], [124, -76]]); oval(104, -92, 3, 3); line([[-84, -4], [-20, -10], [30, 10], [-20, 26], [-70, 20]], 1.8); hatch(-60, 20, 70, 20, 9); line([[-120, 20], [-138, -4], [-104, -4]], 1.8); water(56, 6); break;
    case 'fern':
      for (const [x, lean, t] of [[-70, -0.3, 250], [30, 0.25, 290], [110, 0.6, 190]]) { const stem = Array.from({ length: 14 }, (_, i) => { const u = i / 13; return [x + lean * t * u * u, 150 - t * u]; }); line(stem, 2); stem.slice(3).forEach(([a, b], i) => { const l = 46 * Math.sin(Math.PI * (0.25 + 0.7 * (i / 11))); line([[a, b], [a - l * 0.6, b - 8], [a - l, b + 6]], 1.4); line([[a, b], [a + l * 0.6, b - 8], [a + l, b + 6]], 1.4); }); } line([[-150, 150], [-152, 70], [-138, 30], [-112, 34], [-112, 58], [-128, 58], [-126, 46]], 2.4); break;
    case 'fish': for (const [x, y, k] of [[-120, -50, 1], [20, -88, 0.8], [90, 10, 1.1], [-40, 50, 0.9], [150, -60, 0.6]]) { line([[x - 50 * k, y], [x - 20 * k, y - 17 * k], [x + 30 * k, y - 8 * k], [x + 52 * k, y], [x + 30 * k, y + 8 * k], [x - 20 * k, y + 17 * k], [x - 50 * k, y]]); line([[x + 50 * k, y], [x + 74 * k, y - 15 * k], [x + 68 * k, y], [x + 74 * k, y + 15 * k], [x + 50 * k, y]], 1.8); oval(x - 34 * k, y - 4 * k, 2, 2); hatch(x - 30 * k, y + 60 * k, 60 * k, 7, 7); } water(-140, 3); break;
    case 'cat':
      oval(0, 10, 128, 74); line([[-104, 48], [-70, 78], [20, 88], [100, 70], [120, 48]], 2); oval(-62, 28, 46, 38, -2.4, 3.2); line([[-96, 2], [-104, -30], [-78, -12]]); line([[-50, -12], [-30, -34], [-24, 2]]); line([[-86, 28], [-78, 33], [-70, 28]], 2); line([[-54, 28], [-46, 33], [-38, 28]], 2); line([[-66, 40], [-62, 43], [-58, 40]], 2);
      for (const x of [10, 40, 70, 95]) line([[x, -58 + Math.abs(x - 10) * 0.25], [x + 14, -34], [x + 12, -12]], 2); for (const y of [40, 46]) { line([[-80, y], [-100, y - 2], [-122, y + (y - 43)]], 1.1); line([[-44, y], [-24, y - 2], [-4, y + (y - 43)]], 1.1); } break;
    case 'boat':
      line([[-250, -60], [-170, -100], [-80, -72], [10, -108], [120, -70], [250, -96]], 1.5); line([[-150, 0], [-40, 12], [70, 8], [170, -26]]); line([[-150, 0], [-120, 44], [0, 58], [110, 42], [170, -26]]); line([[-150, 0], [-40, -14], [70, -16], [170, -26]], 1.8); straight([-60, -12], [-52, 9]); straight([40, -14], [46, 8]); straight([-10, -4], [-120, 92]); line([[-118, 88], [-140, 100], [-136, 110], [-112, 98]], 2); hatch(-100, 44, 190, 24, 20); water(76, 7); break;
    case 'moon':
      line([[-250, 0], [-170, -36], [-70, -10], [40, -44], [150, -12], [250, -30]], 1.6); for (const [x, t] of [[-220, 60], [-190, 80], [160, 74], [200, 54], [226, 70]]) pine(x, 4, t); oval(52, -104, 30, 30); hatch(-240, 0, 480, 9, 40); straight([-250, 4], [250, 4]); for (let i = 0; i < 9; i++) { const l = 34 - Math.abs(i - 2) * 3; line([[52 - l, 22 + i * 13], [52, 20 + i * 13], [52 + l, 22 + i * 13]], 2); } water(30, 8); break;
    case 'kettle':
      line([[-70, 70], [-84, 40], [-72, -10], [-30, -36], [30, -36], [72, -10], [84, 40], [70, 70], [-70, 70]]); oval(0, -38, 32, 7); oval(0, -52, 7, 7); line([[-78, 20], [-110, -4], [-120, -34]]); line([[-70, -2], [-98, -28], [-108, -38], [-120, -34]]); line([[-44, -32], [-52, -92], [0, -116], [52, -92], [44, -32]], 3.4); hatch(20, 62, 50, 40, 9); line([[-128, -48], [-140, -72], [-124, -92], [-140, -118]], 1.5);
      line([[128, 26], [134, 70], [184, 70], [190, 26]]); oval(159, 26, 31, 7); oval(196, 46, 13, 14, -1.4, 1.5); line([[150, 10], [156, -8], [148, -26]], 1.4); line([[168, 10], [174, -8], [166, -26]], 1.4); break;
    case 'path':
      line([[-70, 150], [-40, 60], [30, 0], [10, -50], [30, -80]], 2); line([[90, 150], [80, 70], [90, 10], [50, -44], [48, -80]], 2); for (const [x, y, t] of [[-190, 90, 210], [-120, 30, 150], [170, 80, 220], [120, 10, 130], [-60, -20, 100]]) { line([[x, y], [x + 5, y - t * 0.5], [x - 3, y - t]], 3); for (let i = 0; i < 5; i++) { const s = i % 2 ? 1 : -1; const b = y - t * (0.45 + i * 0.1); line([[x, b], [x + s * 26, b - 22], [x + s * 46, b - 30]], 1.5); } }
      for (let i = 0; i < 46; i++) { const x = (r() - 0.5) * 460; const y = 20 + r() * 130; line([[x, y], [x + 6, y - 5], [x + 11, y], [x + 5, y + 4], [x, y]], 1.2); } break;
    case 'snow':
      line([[-250, -30], [-120, -52], [40, -30], [250, -56]], 1.6); for (const [x, t] of [[-200, 100], [-160, 74], [150, 110], [196, 84]]) pine(x, -20, t); for (let i = 0; i < 9; i++) { const u = i / 8; const x = -40 + 90 * Math.sin(u * 2.2) + (i % 2 ? 9 : -9) * (1.6 - u); const y = 140 - 150 * u; const k = 1.5 - 1.05 * u; oval(x, y, 7 * k, 12 * k); oval(x + 1, y + 17 * k, 5 * k, 6 * k); }
      for (let i = 0; i < 60; i++) oval((r() - 0.5) * 500, (r() - 0.6) * 280, 1.6, 1.6, 0, Math.PI * 2, 1.2); break;
  }
}
