/**
 * Geometry of the field: one dot per ad. The groups short of the line stand against it, each on its
 * own even grid, wider the nearer the line. The page measures a box and scales these units to it;
 * a report draws them as SVG, where a path with round caps and `stroke-dasharray="0 pitch"` puts a
 * dot in every cell a segment covers.
 */

export interface Block {
  n: number;
  cols: number;
  rows: number;
  /** From one dot to the next, across and down. */
  pitch: number;
  /** Where it ends, from the left; nothing for an empty block. */
  right?: number;
  d: string;
}

export interface Mass {
  width: number;
  height: number;
  /** Width left empty at the far end. */
  spare: number;
  /** Width between two groups. */
  gap: number;
  /** In the order of `counts`, left to right. Empty groups are left out of the drawing. */
  blocks: Block[];
}

/** The middle of the k-th dot of a block that ends at `right`: down, then leftwards. */
export function columnCell(
  right: number,
  { rows, pitch }: Pick<Block, "rows" | "pitch">,
  k: number,
): [number, number] {
  return [right - (Math.floor(k / rows) + 0.5) * pitch, ((k % rows) + 0.5) * pitch];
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
        `minmax(min-content,${b.cols * b.pitch}fr)`,
      ]),
  ].join(" ");
}

/**
 * Groups of dots standing against the right edge (the line), filled column by column from there, in
 * a box `aspect` times as wide as it is high. `scale` gives each group's pitch against the others:
 * the box is as few units high as still holds them (or `height`, if given), and every group fills
 * its height. With `flush`
 * the width that is over goes between the groups, so that the mass reaches the far edge too.
 */
export function mass(
  counts: readonly number[],
  {
    aspect,
    gap,
    scale,
    height: fixed,
  }: { aspect: number; gap: number; scale: readonly number[]; height?: number },
  flush = false,
): Mass {
  const groups = counts.filter((n) => n > 0).length;
  const gaps = gap * Math.max(0, groups - 1);
  const shape = (height: number) =>
    counts.map((n, k) => {
      const rows = Math.max(1, Math.floor(height / scale[k]!));
      return { n, rows, pitch: height / rows, cols: Math.ceil(n / rows) };
    });
  const used = (height: number) => shape(height).reduce((sum, b) => sum + b.cols * b.pitch, gaps);
  // with a height given, every group keeps its pitch whatever it holds, unless it could not fit
  let height = fixed ?? Math.ceil(Math.max(...scale) * 8);
  while (used(height) > aspect * height) height += 1;
  const width = aspect * height;
  const spare = width - used(height);
  const apart = flush && groups > 1 ? gap + spare / (groups - 1) : gap;

  let edge = width;
  const blocks: Block[] = [];
  for (const block of shape(height).reverse()) {
    const right = block.n > 0 ? edge : undefined;
    let d = "";
    for (let col = 0; col < block.cols; col++) {
      const here = Math.min(block.rows, block.n - col * block.rows);
      const [x, y] = columnCell(edge, block, col * block.rows);
      d += `M${x} ${y}v${(here - 1) * block.pitch + 0.01}`;
    }
    blocks.unshift({ ...block, right, d });
    if (block.n > 0) edge -= block.cols * block.pitch + apart;
  }
  return { width, height, spare: flush && groups > 1 ? 0 : spare, gap: apart, blocks };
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
 * The dots over the line, in a box of `width` by `height`. They are larger than any of the mass's,
 * `largest` apart while there is room, and closer as their number asks.
 */
export function pile(n: number, width: number, height: number, largest: number) {
  let cell = largest;
  const fits = () => Math.ceil(n / Math.floor(width / cell)) * cell <= height;
  while (cell > largest / 100 && !fits()) cell -= largest / 100;
  const cols = Math.max(1, Math.floor(width / cell));
  const { d, ...box } = rows(n, cols);
  return { d, cell, ...box };
}
