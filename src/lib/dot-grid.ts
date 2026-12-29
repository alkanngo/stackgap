/**
 * Geometry of a still picture of the field: one dot per ad on one even grid, in the units of an
 * SVG view box, one unit a dot's cell. A path drawn with round caps and `stroke-dasharray="0 1"`
 * puts a dot in every cell a segment covers.
 */

export interface Block {
  n: number;
  /** Columns the block is wide. */
  cols: number;
  /** The column it ends at, counted from the left; nothing for an empty block. */
  right?: number;
  d: string;
}

export interface Mass {
  width: number;
  rows: number;
  /** Columns left empty at the far end. */
  spare: number;
  /** Columns between two groups. */
  gap: number;
  /** In the order of `counts`, left to right. Empty groups are left out of the drawing. */
  blocks: Block[];
}

/** The middle of the k-th dot of a block that ends at column `right`: down, then leftwards. */
export function columnCell(right: number, rows: number, k: number): [number, number] {
  return [right - Math.floor(k / rows) - 0.5, (k % rows) + 0.5];
}

/** The middle of the k-th dot of rows of `cols`: rightwards, then down. */
export function rowCell(k: number, cols: number): [number, number] {
  return [(k % cols) + 0.5, Math.floor(k / cols) + 0.5];
}

/**
 * The columns of a grid for the words over a mass: each group's track ends where its dots do, and
 * a narrow group lends its words room from the others.
 */
export function labelTracks({ blocks, spare, gap }: Mass): string {
  return [
    `minmax(0,${spare}fr)`,
    ...blocks
      .filter((b) => b.n > 0)
      .flatMap((b, k) => [
        ...(k ? [`minmax(0.5rem,${gap}fr)`] : []),
        `minmax(max-content,${b.cols}fr)`,
      ]),
  ].join(" ");
}

/**
 * Groups of dots standing against the right edge (the line), filled column by column from there,
 * `gap` columns apart, in a box `aspect` times as wide as it is high. With `flush` the columns
 * that are over go between the groups, so that the mass reaches the far edge too.
 */
export function mass(
  counts: readonly number[],
  aspect: number,
  gap: number,
  minRows: number,
  flush = false,
): Mass {
  const gaps = gap * Math.max(0, counts.filter((n) => n > 0).length - 1);
  let rows = minRows;
  const used = () => counts.reduce((sum, n) => sum + Math.ceil(n / rows), gaps);
  while (used() > Math.round(aspect * rows)) rows += 1;
  const width = Math.round(aspect * rows);
  const between = counts.filter((n) => n > 0).length - 1;
  const spare = width - used();
  const apart = flush && between > 0 ? gap + spare / between : gap;

  let edge = width;
  const blocks: Block[] = [];
  for (const n of [...counts].reverse()) {
    const cols = Math.ceil(n / rows);
    const right = n > 0 ? edge : undefined;
    let d = "";
    for (let col = 0; col < cols; col++) {
      const here = Math.min(rows, n - col * rows);
      const [x, y] = columnCell(edge, rows, col * rows);
      d += `M${x} ${y}v${here - 1 + 0.01}`;
    }
    blocks.unshift({ n, cols, right, d });
    if (n > 0) edge -= cols + apart;
  }
  return { width, rows, spare: flush && between > 0 ? 0 : spare, gap: apart, blocks };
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
export function pile(n: number, width: number, height: number, largest = 1.8) {
  let cell = largest;
  const fits = () => Math.ceil(n / Math.floor(width / cell)) * cell <= height;
  while (cell > 0.2 && !fits()) cell -= 0.1;
  const cols = Math.max(1, Math.floor(width / cell));
  const { d, ...box } = rows(n, cols);
  return { d, cell, ...box };
}
