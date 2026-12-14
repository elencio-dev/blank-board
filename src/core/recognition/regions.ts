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

/** A connected group of ink pixels (8-connected). */
export interface Blob {
  id: number;
  x0: number;
  y0: number;
  /** Inclusive. */
  x1: number;
  y1: number;
  area: number;
}

/** Labels the ink pixels of a mask by blob; pixels that are not ink get -1. */
export function labelInk(mask: Uint8Array, width: number, height: number): { labels: Int32Array; blobs: Blob[] } {
  const labels = new Int32Array(width * height).fill(-1);
  const blobs: Blob[] = [];
  const stack = new Int32Array(width * height);
  for (let seed = 0; seed < labels.length; seed++) {
    if (!mask[seed] || labels[seed] !== -1) continue;
    const blob: Blob = { id: blobs.length, x0: width, y0: height, x1: -1, y1: -1, area: 0 };
    let top = 0;
    stack[top++] = seed;
    labels[seed] = blob.id;
    while (top > 0) {
      const p = stack[--top]!;
      const x = p % width;
      const y = (p - x) / width;
      blob.area++;
      if (x < blob.x0) blob.x0 = x;
      if (x > blob.x1) blob.x1 = x;
      if (y < blob.y0) blob.y0 = y;
      if (y > blob.y1) blob.y1 = y;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const q = ny * width + nx;
          if (mask[q] && labels[q] === -1) {
            labels[q] = blob.id;
            stack[top++] = q;
          }
        }
    }
    blobs.push(blob);
  }
  return { labels, blobs };
}

/** Grows every ink pixel into a square of radius `r` (bridges small gaps, such as the gaps of a dashed line). */
export function dilate(mask: Uint8Array, width: number, height: number, r: number): Uint8Array {
  const horizontal = new Uint8Array(mask.length);
  for (let y = 0; y < height; y++) {
    let last = -Infinity; // the last ink x on this row
    for (let x = 0; x < width; x++) if (mask[y * width + x]) last = x, horizontal[y * width + x] = 1;
    // Spread to both sides, in two sweeps.
    last = -Infinity;
    for (let x = 0; x < width; x++) {
      if (mask[y * width + x]) last = x;
      if (x - last <= r) horizontal[y * width + x] = 1;
    }
    last = Infinity;
    for (let x = width - 1; x >= 0; x--) {
      if (mask[y * width + x]) last = x;
      if (last - x <= r) horizontal[y * width + x] = 1;
    }
  }
  const out = new Uint8Array(mask.length);
  for (let x = 0; x < width; x++) {
    let last = -Infinity;
    for (let y = 0; y < height; y++) {
      if (horizontal[y * width + x]) last = y;
      if (y - last <= r) out[y * width + x] = 1;
    }
    last = Infinity;
    for (let y = height - 1; y >= 0; y--) {
      if (horizontal[y * width + x]) last = y;
      if (last - y <= r) out[y * width + x] = 1;
    }
  }
  return out;
}
