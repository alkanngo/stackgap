# The Field

One dot per live ad, on one grid and in one size.

- `model.ts`: from the shared match scores (src/lib/match) to zones, rows (the skills that move
  most ads, next best first; an ad is drawn in one row only) and the ads over the line.
- `summary.ts`: the same facts as words and numbers. The server renders them for the example
  stack; the browser uses them for the visitor's.
- `layout.ts`: pure function from model and width to dot positions, in whole device pixels. Its
  heights (`GEOMETRY`) are repeated in `.field` in globals.css, so nothing shifts.
- `renderer.ts`: 2D canvas. Only dots that cross the line travel; the rest dissolve into place.
- `field-canvas.tsx`: pointer, touch and keyboard on the canvas.
- `hit.ts`: finding the dot under the pointer and the next one for the arrow keys.

The page around it is src/components/field-view; reports are src/components/report.
