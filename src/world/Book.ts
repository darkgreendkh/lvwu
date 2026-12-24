import * as THREE from 'three';
import type { Page } from './notes';

/** One page, metres; and the picture of it, dots. */
const W = 0.150; const H = 0.212; const DOTS: [number, number] = [724, 1024];
const PARTS = 18;
const TURN = 0.75;
const HAND = '"KaiTi", "STKaiti", "Kaiti SC", "楷体", "FangSong", serif';

/** A book held in front of the eyes, its pages turned one leaf at a time. */
export class Book {
  readonly group = new THREE.Group();
  private readonly tint = { value: 1 };
  private readonly left: THREE.Mesh; private readonly right: THREE.Mesh; private readonly front: THREE.Mesh; private readonly back: THREE.Mesh;
  private readonly pictures = new Map<number, THREE.CanvasTexture>();
  private spread = 0;
  private turning = 0; private way: 1 | -1 = 1;
  private shown = 0;
  open = false;
  onTurn?: () => void;

  constructor(private readonly pages: Page[]) {
    const paper = (side: THREE.Side = THREE.FrontSide): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ side, transparent: true, depthFunc: THREE.AlwaysDepth });
    const page = (sign: number, m: THREE.Material, order: number): THREE.Mesh => {
      const mesh = new THREE.Mesh(this.leaf(), m); mesh.renderOrder = order; mesh.frustumCulled = false;
      this.bend(mesh.geometry, sign > 0 ? 0 : Math.PI, 0.16);
      this.group.add(mesh); return mesh;
    };
    const cover = new THREE.Mesh(new THREE.PlaneGeometry(W * 2 + 0.014, H + 0.012), new THREE.MeshBasicMaterial({ color: 0x4a1c14, transparent: true, depthFunc: THREE.AlwaysDepth }));
    cover.renderOrder = 60; cover.position.z = -0.002; this.group.add(cover);
    // The left page is the back of a leaf turned over.
    this.right = page(1, paper(), 61); this.left = page(-1, paper(THREE.BackSide), 61);
    this.front = page(1, paper(), 62); this.back = page(1, paper(THREE.BackSide), 62);
    this.group.visible = false;
    this.group.traverse((o) => { o.castShadow = false; });
  }

  private leaf(): THREE.BufferGeometry { return new THREE.PlaneGeometry(W, H, PARTS, 1); }

  /** Lays a leaf bound at x = 0 over at `angle` (0 right, pi left), its free edge lagging by `curl`. */
  private bend(g: THREE.BufferGeometry, angle: number, curl: number): void {
    const p = g.attributes.position as THREE.BufferAttribute; let x = 0; let z = 0; const step = W / PARTS; const rows: [number, number][] = [[0, 0]];
    for (let i = 1; i <= PARTS; i++) {
      const u = i / PARTS; const lift = Math.cos(angle) >= 0 ? 1 : -1;
      // Rises out of the binding, then lies down again.
      const a = angle + lift * curl * (1 - 2.1 * u) + 0;
      x += Math.cos(a) * step; z += Math.sin(a) * step; rows.push([x, Math.max(0, z)]);
    }
    for (let j = 0, k = 0; j < 2; j++) for (let i = 0; i <= PARTS; i++, k++) p.setXYZ(k, rows[i][0], j ? -H / 2 : H / 2, rows[i][1]);
    p.needsUpdate = true;
  }

  private picture(n: number): THREE.Texture {
    let t = this.pictures.get(n);
    if (!t) {
      const c = document.createElement('canvas'); [c.width, c.height] = DOTS;
      paint(c.getContext('2d')!, this.pages[n], n, n % 2 === 1);
      t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; this.pictures.set(n, t);
    }
    return t;
  }

  /** The back of a leaf is seen mirrored, so its picture is laid the other way round. */
  private wear(m: THREE.Mesh, n: number, mirrored: boolean): void {
    const material = m.material as THREE.MeshBasicMaterial; const known = n >= 0 && n < this.pages.length;
    const t = known ? this.picture(n) : null; const uv = m.geometry.attributes.uv as THREE.BufferAttribute;
    for (let j = 0, k = 0; j < 2; j++) for (let i = 0; i <= PARTS; i++, k++) uv.setX(k, mirrored ? 1 - i / PARTS : i / PARTS);
    uv.needsUpdate = true;
    if (!!material.map !== !!t) material.needsUpdate = true;
    material.map = t; m.visible = known;
  }

  private lay(): void {
    const { spread, turning, way } = this; const at = spread * 2;
    const moving = turning > 0;
    // Under a leaf on its way lie the page before it and the one behind it.
    this.wear(this.left, moving && way < 0 ? at - 2 : at, true); this.wear(this.right, moving && way > 0 ? at + 3 : at + 1, false);
    if (moving) { this.wear(this.front, way > 0 ? at + 1 : at - 1, false); this.wear(this.back, way > 0 ? at + 2 : at, true); }
    this.front.visible &&= moving; this.back.visible &&= moving;
  }

  show(): void { this.open = true; this.turning = 0; this.lay(); }
  close(): void { this.open = false; }

  /** Turns a leaf forward or back; past the last one the book is shut. */
  turn(way: 1 | -1): void {
    if (!this.open || this.turning > 0) return;
    const next = this.spread + way;
    if (next < 0) return;
    if (next * 2 >= this.pages.length) { this.close(); this.spread = 0; return; }
    this.way = way; this.turning = 1e-4; this.onTurn?.(); this.lay();
  }

  update(dt: number, camera: THREE.PerspectiveCamera, exposure: number, lit: number): void {
    this.shown += ((this.open ? 1 : 0) - this.shown) * (1 - Math.exp(-dt * 9));
    this.group.visible = this.shown > 0.02;
    if (!this.group.visible) return;
    if (this.turning > 0) {
      this.turning = Math.min(1, this.turning + dt / TURN);
      const k = THREE.MathUtils.smootherstep(this.turning, 0, 1); const angle = Math.PI * (this.way > 0 ? k : 1 - k); const curl = 0.16 + 0.55 * Math.sin(Math.PI * k) * (this.way > 0 ? -1 : 1) * Math.sign(Math.cos(angle) || 1);
      this.bend(this.front.geometry, angle, curl); this.bend(this.back.geometry, angle, curl);
      if (this.turning === 1) { this.turning = 0; this.spread += this.way; this.lay(); }
    }
    // Fits the height of the picture whatever the field of view.
    const far = 0.34; const half = far * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2); const size = Math.min((half * 1.62) / H, (half * 1.8 * camera.aspect) / (W * 2));
    const ease = 1 - this.shown;
    this.group.quaternion.copy(camera.quaternion); 
    // A leaf standing up would reach the reader's nose: turned pages rise less than they would.
    this.group.scale.set(size, size, size * 0.42);
    this.group.position.set(0, -0.012 - ease * half * 1.9, -far).applyQuaternion(camera.quaternion).add(camera.position);
    this.group.rotateX(-0.10 - ease * 0.7);
    // Paper as bright as paper is in this room, however wide the eyes are open.
    this.tint.value = (0.84 + 0.2 * lit) / exposure;
    this.group.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined; if (m?.map) m.color.setRGB(1, 0.985, 0.95).multiplyScalar(this.tint.value); else if (m) m.color.setRGB(0.07, 0.012, 0.007).multiplyScalar(this.tint.value); });
  }
}

/** Writes and draws a page. */
function paint(c: CanvasRenderingContext2D, page: Page, n: number, right: boolean): void {
  const [w, h] = DOTS;
  c.fillStyle = '#f4ecd9'; c.fillRect(0, 0, w, h);
  let s = n * 97 + 13; const r = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < 1600; i++) { c.fillStyle = `rgba(120,95,60,${0.02 + 0.05 * r()})`; c.fillRect(r() * w, r() * h, 1 + r() * 5, 1); }
  // Darker toward the binding and at the edges.
  const fold = c.createLinearGradient(right ? 0 : w, 0, right ? w : 0, 0); fold.addColorStop(0, 'rgba(70,50,30,.42)'); fold.addColorStop(0.10, 'rgba(70,50,30,.10)'); fold.addColorStop(0.35, 'rgba(70,50,30,0)'); fold.addColorStop(1, 'rgba(90,65,35,.10)');
  c.fillStyle = fold; c.fillRect(0, 0, w, h);
  c.fillStyle = '#33302c'; c.textBaseline = 'alphabetic';
  let y = 150; const x0 = right ? 92 : 72; const wide = w - 164;
  if (page.title) { c.font = `${n ? 46 : 66}px ${HAND}`; if (!n) { c.textAlign = 'center'; c.fillText(page.title, w / 2, 210); y = 300; } else { c.fillText(page.title, x0, y); y += 84; } }
  c.font = `35px ${HAND}`;
  for (const line of page.text) {
    let row = '';
    if (!n) { c.fillText(line, w / 2, y); y += 58; continue; }
    for (const ch of line) {
      // No stop or comma at the head of a line.
      if (c.measureText(row + ch).width > wide && !'，。、；：！？”'.includes(ch)) { c.fillText(row, x0, y); y += 58; row = ''; }
      row += ch;
    }
    c.fillText(row, x0, y); y += 74;
  }
  c.textAlign = 'left';
  if (page.draw) { c.save(); c.translate(w / 2, (Math.max(y, 420) + h - 90) / 2); const k = Math.min(1.15, (h - 110 - Math.max(y, 420)) / 330); c.scale(k, k); sketch(c, page.draw, r); c.restore(); }
  c.fillStyle = '#8a7f6d'; c.font = `22px ${HAND}`; if (n) c.fillText(String(n), right ? w - 92 : 72, h - 52);
}

/** Pencil drawings, in a box 520 x 330 round the middle: each line is drawn twice, never quite the same. */
function sketch(c: CanvasRenderingContext2D, what: NonNullable<Page['draw']>, r: () => number): void {
  c.lineCap = 'round'; c.lineJoin = 'round';
  const line = (p: number[][], width = 2.4, closed = false): void => {
    for (let pass = 0; pass < 2; pass++) {
      c.strokeStyle = `rgba(62,56,50,${pass ? 0.35 : 0.72})`; c.lineWidth = width * (pass ? 0.7 : 1); c.beginPath();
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
      line([[-250, 30], [-150, -20], [-60, 8], [60, -30], [170, 0], [250, 24]], 1.4); for (const [x, t] of [[-205, 110], [-168, 140], [178, 150], [212, 105]]) pine(x, 62, t);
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
