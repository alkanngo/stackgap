/**
 * Geometry of a still picture of the field: one dot per ad on one even grid, in the units of an
 * SVG view box, one unit a dot's cell. A path drawn with round caps and `stroke-dasharray="0 1"`
 * puts a dot in every cell a segment covers.
 */

export interface Block {
  n: number;
  /** Columns the block is wide. */
  cols: number;
  d: string;
}

export interface Mass {
  width: number;
  rows: number;
  /** Columns left empty at the far end. */
  spare: number;
  /** In the order of `counts`, left to right. Empty groups are left out of the drawing. */
  blocks: Block[];
}

/**
 * Groups of dots standing against the right edge (the line), filled column by column from there,
 * `gap` columns apart, in a box `aspect` times as wide as it is high.
 */
export function mass(
  counts: readonly number[],
  aspect: number,
  gap: number,
  minRows: number,
): Mass {
  const gaps = gap * Math.max(0, counts.filter((n) => n > 0).length - 1);
  let rows = minRows;
  const used = () => counts.reduce((sum, n) => sum + Math.ceil(n / rows), gaps);
  while (used() > Math.round(aspect * rows)) rows += 1;
  const width = Math.round(aspect * rows);

  let right = width;
  const blocks: Block[] = [];
  for (const n of [...counts].reverse()) {
    const cols = Math.ceil(n / rows);
    let d = "";
    for (let col = 0; col < cols; col++) {
      const here = Math.min(rows, n - col * rows);
      d += `M${right - col - 0.5} 0.5v${here - 1 + 0.01}`;
    }
    blocks.unshift({ n, cols, d });
    if (n > 0) right -= cols + gap;
  }
  return { width, rows, spare: width - used(), blocks };
}

/** `n` dots in rows from the left edge, `cols` to a row. */
export function rows(n: number, cols: number) {
  let d = "";
  for (let row = 0; row * cols < n; row++) {
    d += `M0.5 ${row + 0.5}h${Math.min(cols, n - row * cols) - 1 + 0.01}`;
  }
  return { d, width: cols, height: Math.ceil(n / cols) };
}

/**
 * The dots over the line, in a box of `width` by `height` cells of the mass. They are larger than
 * the mass's, as large as their number allows: `cell` is their size in the mass's cells.
 */
export function pile(n: number, width: number, height: number) {
  let cell = 1.8;
  const fits = () => Math.ceil(n / Math.floor(width / cell)) * cell <= height;
  while (cell > 0.6 && !fits()) cell -= 0.1;
  const { d, ...box } = rows(n, Math.max(1, Math.floor(width / cell)));
  return { d, cell, ...box };
}
