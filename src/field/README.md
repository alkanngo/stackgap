# The Field

One dot per live ad. Every scored ad short of the line stands in one mass against it, the ads over
it pile up on the right at twice the size, and the ads without a score lie under both.

- `model.ts`: from the shared match scores (src/lib/match) to zones, how many skills each ad
  lacks, the skills that move most ads and the ads over the line.
- `summary.ts`: the same facts as words and numbers. The server renders them for the example
  stack; the browser uses them for the visitor's.
- `layout.ts`: pure function from model and measured boxes to dot positions, on the grid of
  src/lib/dot-grid.ts, which draws the picture of a report too.
- `renderer.ts`: 2D canvas. Only dots that cross the line travel; each group of the others slides
  as one block while it dissolves into its new picture.
- `field-canvas.tsx`: pointer, touch and keyboard on the canvas.
- `hit.ts`: finding the dot under the pointer and the next one for the arrow keys.

The page around it is src/components/field-view; reports are src/components/report.
