/** How much of a line is shown on each side of the word found in it. */
const AROUND = 60;

/**
 * The part of a CV line around the word at `[start, end)`, cut at spaces, as before, the word and
 * after. A CV line may be a whole paragraph: forty of those would bury the skills.
 */
export function excerpt(
  line: string,
  [start, end]: readonly [number, number],
): [before: string, word: string, after: string] {
  let before = line.slice(0, start);
  let after = line.slice(end);
  if (before.length > AROUND) {
    const cut = before.slice(-AROUND);
    before = `…${cut.slice(cut.indexOf(" ") + 1)}`;
  }
  if (after.length > AROUND) {
    const cut = after.slice(0, AROUND);
    const space = cut.lastIndexOf(" ");
    after = `${space > 0 ? cut.slice(0, space) : cut}…`;
  }
  return [before, line.slice(start, end), after];
}
