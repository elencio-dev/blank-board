import type { Raster } from '../../src/core/recognition/raster';

type Rgb = [number, number, number];
const hexToRgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;

/** Draws simple diagrams into raw RGBA pixels: no canvas needed, so it runs in jsdom and node. */
export class Synth {
  readonly data: Uint8ClampedArray;
  constructor(readonly width: number, readonly height: number, background = '#ffffff') {
    this.data = new Uint8ClampedArray(width * height * 4);
    const [r, g, b] = hexToRgb(background);
    for (let i = 0; i < width * height; i++) this.data.set([r, g, b, 255], i * 4);
  }

  private put(x: number, y: number, color: Rgb) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    this.data.set([...color, 255], (y * this.width + x) * 4);
  }

  /** Paints every pixel of the box where `inside` is true. */
  private paint(x0: number, y0: number, x1: number, y1: number, color: string, inside: (x: number, y: number) => boolean) {
    const rgb = hexToRgb(color);
    for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(this.height - 1, Math.ceil(y1)); y++)
      for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(this.width - 1, Math.ceil(x1)); x++) if (inside(x, y)) this.put(x, y, rgb);
  }

  /** A shape's outline of the given thickness (centred on the ideal outline), optionally filled. */
  private outlined(x0: number, y0: number, x1: number, y1: number, dist: (x: number, y: number) => number, inside: (x: number, y: number) => boolean, o: { stroke?: string; fill?: string; thick?: number }) {
    const t = (o.thick ?? 3) / 2;
    if (o.fill) this.paint(x0 - t, y0 - t, x1 + t, y1 + t, o.fill, inside);
    this.paint(x0 - t, y0 - t, x1 + t, y1 + t, o.stroke ?? '#000000', (x, y) => Math.abs(dist(x, y)) <= t);
    return this;
  }

  rect(x: number, y: number, w: number, h: number, o: { stroke?: string; fill?: string; thick?: number; radius?: number } = {}) {
    const r = o.radius ?? 0;
    const cx = x + w / 2;
    const cy = y + h / 2;
    // Signed distance to a (rounded) rectangle outline.
    const dist = (px: number, py: number) => {
      const qx = Math.abs(px - cx) - (w / 2 - r);
      const qy = Math.abs(py - cy) - (h / 2 - r);
      return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
    };
    return this.outlined(x, y, x + w, y + h, dist, (px, py) => dist(px, py) <= 0, o);
  }

  ellipse(x: number, y: number, w: number, h: number, o: { stroke?: string; fill?: string; thick?: number } = {}) {
    const a = w / 2;
    const b = h / 2;
    const cx = x + a;
    const cy = y + b;
    const k = (px: number, py: number) => Math.hypot((px - cx) / a, (py - cy) / b);
    return this.outlined(x, y, x + w, y + h, (px, py) => (k(px, py) - 1) * Math.min(a, b), (px, py) => k(px, py) <= 1, o);
  }

  diamond(x: number, y: number, w: number, h: number, o: { stroke?: string; fill?: string; thick?: number } = {}) {
    const a = w / 2;
    const b = h / 2;
    const cx = x + a;
    const cy = y + b;
    const k = (px: number, py: number) => Math.abs(px - cx) / a + Math.abs(py - cy) / b;
    const scale = (a * b) / Math.hypot(a, b);
    return this.outlined(x, y, x + w, y + h, (px, py) => (k(px, py) - 1) * scale, (px, py) => k(px, py) <= 1, o);
  }

  /** A straight stroke; `dash` > 0 draws dashes of that length with gaps of the same length. */
  line(x1: number, y1: number, x2: number, y2: number, o: { stroke?: string; thick?: number; dash?: number } = {}) {
    const t = (o.thick ?? 3) / 2;
    const len = Math.hypot(x2 - x1, y2 - y1);
    this.paint(Math.min(x1, x2) - t, Math.min(y1, y2) - t, Math.max(x1, x2) + t, Math.max(y1, y2) + t, o.stroke ?? '#000000', (px, py) => {
      const u = Math.max(0, Math.min(1, ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / (len * len)));
      if (o.dash && Math.floor((u * len) / o.dash) % 2 === 1) return false;
      return Math.hypot(px - (x1 + u * (x2 - x1)), py - (y1 + u * (y2 - y1))) <= t;
    });
    return this;
  }

  /** A polyline with a filled triangular head at its last point. */
  arrow(points: Array<[number, number]>, o: { stroke?: string; thick?: number; head?: number; dash?: number; tail?: boolean } = {}) {
    const head = o.head ?? 14;
    for (let i = 1; i < points.length; i++) this.line(...points[i - 1]!, ...points[i]!, o);
    this.arrowHead(points[points.length - 2]!, points[points.length - 1]!, head, o.stroke ?? '#000000');
    if (o.tail) this.arrowHead(points[1]!, points[0]!, head, o.stroke ?? '#000000');
    return this;
  }

  /**
   * A quadratic arc from `a` to `b`, bulging to the right of the direction of travel by `curve` × length
   * (the same convention as the editor), with a head at `b` (and at `a` with `tail`).
   */
  curvedArrow(a: [number, number], b: [number, number], curve: number, o: { stroke?: string; thick?: number; head?: number; arrow?: boolean; tail?: boolean; dash?: number } = {}) {
    const c: [number, number] = [(a[0] + b[0]) / 2 - (b[1] - a[1]) * curve, (a[1] + b[1]) / 2 + (b[0] - a[0]) * curve];
    const at = (t: number): [number, number] => [(1 - t) ** 2 * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1]];
    const steps = o.dash ? 150 : 60;
    // `dash`: that many steps drawn, then that many skipped (a step is about 3px on a 400px curve)
    for (let i = 0; i < steps; i++) if (!o.dash || Math.floor(i / o.dash) % 2 === 0) this.line(...at(i / steps), ...at((i + 1) / steps), o);
    if (o.arrow !== false) this.arrowHead(c, b, o.head ?? 14, o.stroke ?? '#000000');
    if (o.tail) this.arrowHead(c, a, o.head ?? 14, o.stroke ?? '#000000');
    return this;
  }

  private arrowHead(from: [number, number], tip: [number, number], size: number, color: string) {
    const ang = Math.atan2(tip[1] - from[1], tip[0] - from[0]);
    const base = (s: number): [number, number] => [tip[0] - Math.cos(ang) * size + Math.cos(ang + Math.PI / 2) * s, tip[1] - Math.sin(ang) * size + Math.sin(ang + Math.PI / 2) * s];
    const [a, b] = [base(size * 0.45), base(-size * 0.45)];
    const sign = (p: [number, number], q: [number, number], r: [number, number]) => (p[0] - r[0]) * (q[1] - r[1]) - (q[0] - r[0]) * (p[1] - r[1]);
    this.paint(tip[0] - size, tip[1] - size, tip[0] + size, tip[1] + size, color, (px, py) => {
      const p: [number, number] = [px, py];
      const d1 = sign(p, tip, a);
      const d2 = sign(p, a, b);
      const d3 = sign(p, b, tip);
      return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
    });
  }

  /** A flat colour with no outline: a panel as in infographics. */
  fillRect(x: number, y: number, w: number, h: number, color: string) {
    this.paint(x, y, x + w, y + h, color, () => true);
    return this;
  }

  fillEllipse(x: number, y: number, w: number, h: number, color: string) {
    const [a, b] = [w / 2, h / 2];
    this.paint(x, y, x + w, y + h, color, (px, py) => Math.hypot((px - x - a) / a, (py - y - b) / b) <= 1);
    return this;
  }

  /** A solid block, standing in for a line of text or an icon. */
  block(x: number, y: number, w: number, h: number, color = '#000000') {
    this.paint(x, y, x + w, y + h, color, () => true);
    return this;
  }

  raster(): Raster {
    return { width: this.width, height: this.height, data: this.data };
  }
}
