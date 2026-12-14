/** A connected patch of page (not ink). Patches that do not touch the image edge are enclosed by ink. */
export interface Hole {
  id: number;
  x0: number;
  y0: number;
  /** Inclusive. */
  x1: number;
  y1: number;
  area: number;
  border: boolean;
}

/** Labels every page pixel with its patch (4-connected); ink pixels get -2. */
export function labelBackground(mask: Uint8Array, width: number, height: number): { labels: Int32Array; holes: Hole[] } {
  const labels = new Int32Array(width * height);
  for (let i = 0; i < labels.length; i++) labels[i] = mask[i] ? -2 : -1;
  const holes: Hole[] = [];
  const stack = new Int32Array(width * height);
  for (let seed = 0; seed < labels.length; seed++) {
    if (labels[seed] !== -1) continue;
    const hole: Hole = { id: holes.length, x0: width, y0: height, x1: -1, y1: -1, area: 0, border: false };
    let top = 0;
    stack[top++] = seed;
    labels[seed] = hole.id;
    while (top > 0) {
      const p = stack[--top]!;
      const x = p % width;
      const y = (p - x) / width;
      hole.area++;
      if (x < hole.x0) hole.x0 = x;
      if (x > hole.x1) hole.x1 = x;
      if (y < hole.y0) hole.y0 = y;
      if (y > hole.y1) hole.y1 = y;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) hole.border = true;
      const visit = (q: number) => {
        if (labels[q] === -1) {
          labels[q] = hole.id;
          stack[top++] = q;
        }
      };
      if (x > 0) visit(p - 1);
      if (x < width - 1) visit(p + 1);
      if (y > 0) visit(p - width);
      if (y < height - 1) visit(p + width);
    }
    holes.push(hole);
  }
  return { labels, holes };
}
