/** A uniform grid over dot centres, for pointing at one of thousands. */
export type HitIndex = {
  /** Nearest dot within `radius` CSS pixels, or -1. */
  nearest: (x: number, y: number, radius: number) => number;
};

export function buildHitIndex(xs: Float32Array, ys: Float32Array, cell = 24): HitIndex {
  const cells = new Map<number, number[]>();
  const key = (cx: number, cy: number) => cy * 4096 + cx;
  for (let i = 0; i < xs.length; i++) {
    const k = key(Math.floor(xs[i]! / cell), Math.floor(ys[i]! / cell));
    const list = cells.get(k);
    if (list) list.push(i);
    else cells.set(k, [i]);
  }
  return {
    nearest(x, y, radius) {
      let best = -1;
      let bestDistance = radius * radius;
      for (let cy = Math.floor((y - radius) / cell); cy <= Math.floor((y + radius) / cell); cy++) {
        for (
          let cx = Math.floor((x - radius) / cell);
          cx <= Math.floor((x + radius) / cell);
          cx++
        ) {
          for (const i of cells.get(key(cx, cy)) ?? []) {
            const d = (xs[i]! - x) ** 2 + (ys[i]! - y) ** 2;
            if (d <= bestDistance) {
              bestDistance = d;
              best = i;
            }
          }
        }
      }
      return best;
    },
  };
}

export type Direction = "left" | "right" | "up" | "down";

/** The dot an arrow key moves to: the nearest one that way, favouring straight ahead. */
export function neighbour(
  xs: Float32Array,
  ys: Float32Array,
  from: number,
  direction: Direction,
): number {
  const sign = direction === "left" || direction === "up" ? -1 : 1;
  const horizontal = direction === "left" || direction === "right";
  let best = from;
  let bestCost = Infinity;
  for (let i = 0; i < xs.length; i++) {
    const dx = xs[i]! - xs[from]!;
    const dy = ys[i]! - ys[from]!;
    const along = sign * (horizontal ? dx : dy);
    if (along <= 0.5) continue;
    const across = Math.abs(horizontal ? dy : dx);
    const cost = along + across * 4;
    if (cost < bestCost) {
      bestCost = cost;
      best = i;
    }
  }
  return best;
}
