/**
 * Takes the markup that job boards leave in an ad's text out of an evidence snippet. Ingest runs it
 * on new rows and the server on stored ones; running it twice changes nothing more. Code and names
 * that use the same signs stay: C#, F#, C++, *nix, **kwargs, 2**8, __init__, snake_case, R&D.
 */
const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decode(whole: string, name: string): string {
  if (!name.startsWith("#")) return ENTITIES[name] ?? whole;
  const code = name[1] === "x" ? parseInt(name.slice(2), 16) : Number(name.slice(1));
  return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
}

export function cleanSnippet(snippet: string): string {
  const clean = snippet
    .replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos|nbsp);/g, decode)
    .replace(/`+/g, "")
    // Bold, paired or cut in half by the snippet's ends.
    .replace(/(?<!\d)\*\*(?!kwargs\b)|\*\*(?!\d|kwargs\b)/g, "")
    // __Two words__ or __Heading:__ is bold; __init__ is a name.
    .replace(/(?<![\p{L}\p{N}])__([^_]*[\s:,.!?][^_]*)__(?![\p{L}\p{N}])/gu, "$1")
    // Heading marks and hashtags; the # of C# and F# follows a letter.
    .replace(/(?<=^|[\s(…])#+(?=\s|\p{L})/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    // A list mark at the start, then list marks run into one line.
    .replace(/^(…?) ?(?:[-*•] )+/, "$1")
    .replace(/ \* /g, " · ");
  // A snippet of nothing but markup is kept: evidence is never empty.
  return clean || snippet;
}
