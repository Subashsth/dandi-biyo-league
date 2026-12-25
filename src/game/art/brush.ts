/** Small drawing helpers shared by the six places. */
export type Ctx = CanvasRenderingContext2D;
export const TAU = Math.PI * 2;

/** Repeatable random numbers, so every visit looks the same. */
export function random(seed: number): (from?: number, to?: number) => number {
  let s = seed >>> 0;
  return (from = 0, to = 1) => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return from + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (to - from);
  };
}

export function vertical(c: Ctx, y0: number, y1: number, ...colours: string[]): CanvasGradient {
  const g = c.createLinearGradient(0, y0, 0, y1);
  colours.forEach((v, i) => g.addColorStop(colours.length < 2 ? 0 : i / (colours.length - 1), v));
  return g;
}

export function across(c: Ctx, x0: number, x1: number, ...colours: string[]): CanvasGradient {
  const g = c.createLinearGradient(x0, 0, x1, 0);
  colours.forEach((v, i) => g.addColorStop(i / (colours.length - 1), v));
  return g;
}

export function shape(c: Ctx, fill: string | CanvasGradient, ...points: number[]): void {
  c.fillStyle = fill;
  c.beginPath();
  for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
  c.closePath();
  c.fill();
}

export function blob(c: Ctx, fill: string | CanvasGradient, x: number, y: number, rx: number, ry = rx): void {
  c.fillStyle = fill;
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, TAU);
  c.fill();
}

/** Leafy tree lit from the left: dark leaves first, bright leaves last. */
export function tree(c: Ctx, x: number, y: number, size: number, [dark, middle, light]: string[], seed: number): void {
  const r = random(seed);
  c.strokeStyle = '#4a3524';
  c.lineCap = 'round';
  for (const [dx, dy, w] of [[0, -1, 0.17], [-0.35, -1.25, 0.09], [0.38, -1.2, 0.09]]) {
    c.lineWidth = size * w;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x, y - size * 0.6, x + dx * size, y + dy * size);
    c.stroke();
  }
  [dark, middle, light].forEach((colour, layer) => {
    c.fillStyle = colour;
    c.beginPath();
    for (let i = 0; i < 26 - layer * 6; i++) {
      const a = r(0, TAU);
      const d = Math.sqrt(r()) * size * (0.82 - layer * 0.17);
      const px = x + Math.cos(a) * d - layer * size * 0.14;
      const py = y - size * 1.5 + Math.sin(a) * d * 0.78 - layer * size * 0.15;
      const s = size * r(0.13, 0.27) * (1 - layer * 0.22);
      c.moveTo(px + s, py);
      c.arc(px, py, s, 0, TAU);
    }
    c.fill();
  });
}

export function pine(c: Ctx, x: number, y: number, h: number, snow: boolean): void {
  c.fillStyle = '#46311f';
  c.fillRect(x - h * 0.025, y - h * 0.15, h * 0.05, h * 0.15);
  for (let i = 0; i < 6; i++) {
    const top = y - h + i * h * 0.135;
    const w = h * (0.075 + i * 0.037);
    const low = top + h * 0.25;
    shape(c, i % 2 ? '#1f4a43' : '#255248', x, top, x + w, low, x + w * 0.4, low - h * 0.03, x, low + h * 0.012, x - w * 0.45, low - h * 0.03, x - w, low);
    if (snow) shape(c, '#eaf3fa', x, top, x + w * 0.24, top + h * 0.09, x - w * 0.25, low - h * 0.075, x - w * 0.86, low - h * 0.012, x - w * 0.42, top + h * 0.1);
    else shape(c, '#3d7560', x, top, x - w * 0.15, low - h * 0.06, x - w * 0.9, low - h * 0.005);
  }
}

export function grass(c: Ctx, x: number, y: number, h: number, colour: string, lean = 0): void {
  c.strokeStyle = colour;
  c.beginPath();
  for (const k of [-0.6, -0.25, 0.1, 0.45, 0.75]) {
    c.moveTo(x + k * h * 0.12, y);
    c.quadraticCurveTo(x + k * h * 0.2, y - h * 0.6, x + (k * 0.65 + lean) * h, y - h * (1 - Math.abs(k) * 0.35));
  }
  c.stroke();
}

/** Newar-style tiled roof with deep eaves, ribs and a sunlit left slope. */
export function tiledRoof(c: Ctx, x: number, y: number, w: number, h: number, top: number, colour = '#8a4a30'): void {
  const half = w / 2;
  shape(c, 'rgba(30,14,8,.45)', x - half * 0.86, y, x + half * 0.86, y, x + half * 0.7, y + h * 0.32, x - half * 0.7, y + h * 0.32);
  shape(c, colour, x - half, y + 3, x - top / 2, y - h, x + top / 2, y - h, x + half, y + 3);
  shape(c, 'rgba(255,205,150,.26)', x - half, y + 3, x - top / 2, y - h, x, y - h, x - half * 0.1, y + 3);
  c.strokeStyle = 'rgba(45,18,10,.4)';
  c.lineWidth = 1;
  c.beginPath();
  const ribs = Math.max(6, Math.round(w / 9));
  for (let i = 1; i < ribs; i++) {
    const t = i / ribs - 0.5;
    c.moveTo(x + t * top, y - h);
    c.lineTo(x + t * w, y + 3);
  }
  c.stroke();
  c.fillStyle = '#d99a4a';
  c.fillRect(x - half, y + 2, w, 3);
}

export function bricks(c: Ctx, x: number, y: number, w: number, h: number, base: string, seed: number): void {
  c.fillStyle = base;
  c.fillRect(x, y, w, h);
  const r = random(seed);
  for (let yy = 0, row = 0; yy < h; yy += 5, row++) {
    for (let xx = row % 2 ? -5 : 0; xx < w; xx += 10) {
      const a = r();
      c.fillStyle = a < 0.4 ? 'rgba(70,20,10,.2)' : a > 0.75 ? 'rgba(255,190,140,.2)' : 'rgba(0,0,0,0)';
      const left = Math.max(0, xx);
      c.fillRect(x + left, y + yy, Math.min(9, w - left), Math.min(4, h - yy));
    }
  }
  c.fillStyle = across(c, x, x + w, 'rgba(255,214,150,.2)', 'rgba(0,0,0,0)', 'rgba(40,12,30,.3)');
  c.fillRect(x, y, w, h);
}

/** Carved wooden window with a lattice and a wide sill. */
export function carvedWindow(c: Ctx, x: number, y: number, w: number, h: number, glow = false): void {
  c.fillStyle = '#4a2a18';
  c.fillRect(x - w * 0.8, y - 3, w * 1.6, 3);
  c.fillRect(x - w * 0.7, y + h, w * 1.4, 4);
  c.fillRect(x - w / 2 - 2, y, w + 4, h);
  c.fillStyle = glow ? '#ffc765' : '#24130c';
  c.fillRect(x - w / 2 + 1, y + 2, w - 2, h - 4);
  c.strokeStyle = '#6d4326';
  c.lineWidth = 1.2;
  c.beginPath();
  for (let i = 1; i < 4; i++) {
    c.moveTo(x - w / 2 + (w * i) / 4, y + 2);
    c.lineTo(x - w / 2 + (w * i) / 4, y + h - 2);
  }
  c.moveTo(x - w / 2, y + h / 2);
  c.lineTo(x + w / 2, y + h / 2);
  c.stroke();
}
