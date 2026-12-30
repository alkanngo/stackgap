# The Field

One dot per live ad. The scored ads short of the 70% line stand against it in three groups (3 or
more, 2 and 1 skill away). Size follows distance, on one grid: a match is two cells wide, an ad one
or two skills away one, and one further off or without a score two thirds of one. The matches pile
up past the line; the ads the best next skill would move are hollow rings in a group of their own,
short of the line until it is added, so only matches lie past it; the ads without a score lie
under everything. Under 1024 px the field is turned and the line lies across.

- `model.ts`: from the shared match scores (src/lib/match) to zones, how many skills each ad
  lacks, the skills that move most ads and the ads over the line.
- `summary.ts`: the same facts as words and numbers. The server renders them for the example
  stack; the browser uses them for the visitor's.
- `layout.ts`: pure function from model and measured boxes to dot positions, on the grid of
  src/lib/dot-grid.ts, which draws the picture of a report too.
- `renderer.ts`: 2D canvas. Only dots that cross the line travel; each group of the others moves
  as one, its new picture sliding a short way into place.
- `field-canvas.tsx`: pointer, touch and keyboard on the canvas.
- `hit.ts`: finding the dot under the pointer and the next one for the arrow keys.

The page around it is src/components/field-view; reports are src/components/report.
