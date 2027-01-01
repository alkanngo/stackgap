/**
 * The items of a JSON array, read as the body arrives: the whole body is never held. Only the
 * array's closing bracket proves that a body is whole. A download can end early without any error,
 * and a cut at the end of a line would look complete in a lines format.
 */

/** The body ended before its array was closed. */
export class CutBodyError extends Error {
  constructor(readonly items: number) {
    super(`body cut after ${items} items`);
    this.name = "CutBodyError";
  }
}

const OUTSIDE = /["{}[\]]/g;
const INSIDE = /["\\]/g;

/** Yields each object of the array as its own JSON text. */
export async function* arrayItems(body: AsyncIterable<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  /** Text of the item being read that came in earlier chunks. */
  let held: string[] = [];
  let depth = 0;
  let quoted = false;
  let escaped = false;
  let opened = false;
  let closed = false;
  let items = 0;
  for await (const bytes of body) {
    let chunk = decoder.decode(bytes, { stream: true });
    if (!chunk) continue;
    if (!opened) {
      chunk = chunk.trimStart();
      if (!chunk) continue;
      if (chunk[0] !== "[") throw new Error("body is not a JSON array");
      opened = true;
      chunk = chunk.slice(1);
    }
    let from = 0;
    // The first character is escaped by a backslash that ended the chunk before.
    let at = escaped ? 1 : 0;
    escaped = false;
    while (!closed) {
      const pattern = quoted ? INSIDE : OUTSIDE;
      pattern.lastIndex = at;
      const found = pattern.exec(chunk);
      if (!found) break;
      const char = found[0];
      at = found.index + 1;
      if (quoted) {
        if (char === '"') quoted = false;
        else if (at === chunk.length) escaped = true;
        else at++;
      } else if (char === '"') quoted = true;
      else if (char === "{" || char === "[") {
        if (depth++ === 0) from = found.index;
      } else if (depth === 0) {
        closed = true;
      } else if (--depth === 0) {
        items++;
        yield held.join("") + chunk.slice(from, at);
        held = [];
      }
    }
    if (depth > 0) held.push(chunk.slice(from));
    if (closed) break;
  }
  if (!closed) throw new CutBodyError(items);
}
