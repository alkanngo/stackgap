/** HTML to plain text that keeps what the extractor reads: lines, bullets and headings. */
import { Parser } from "htmlparser2";

const BLOCK = new Set(
  "address article blockquote br dd div dl dt figure footer header hr li ol p pre section table tbody td tr ul".split(
    " ",
  ),
);
const HEADING = /^h[1-6]$/;
const SKIP = new Set(["script", "style"]);
const BOLD = new Set(["strong", "b"]);

export function htmlToText(html: string): string {
  const lines: string[] = [];
  let line = "";
  let prefix = "";
  let skipped = 0;
  let bold = 0;
  // A short paragraph that is bold from start to end is a heading in all but name.
  let plain = false;
  let strong = false;

  const flush = () => {
    const text = line.replace(/\s+/g, " ").trim();
    if (text) {
      const heading = prefix === "## " || (prefix === "" && strong && !plain && text.length <= 80);
      lines.push(`${heading ? "## " : prefix}${text}`);
    }
    line = "";
    prefix = "";
    plain = false;
    strong = false;
  };

  const parser = new Parser({
    onopentag(name) {
      if (SKIP.has(name)) skipped++;
      else if (BOLD.has(name)) bold++;
      else if (HEADING.test(name)) {
        flush();
        prefix = "## ";
      } else if (BLOCK.has(name)) {
        // <li><p>text</p></li> stays one bullet.
        if (line.trim() || name === "br" || name === "li") flush();
        if (name === "li") prefix = "- ";
      }
    },
    ontext(text) {
      if (skipped) return;
      line += text;
      if (/[\p{L}\p{N}]/u.test(text)) {
        if (bold) strong = true;
        else plain = true;
      }
    },
    onclosetag(name) {
      if (SKIP.has(name)) skipped--;
      else if (BOLD.has(name)) bold--;
      else if (HEADING.test(name) || BLOCK.has(name)) {
        if (name !== "br") flush();
      }
    },
  });
  parser.write(html);
  parser.end();
  flush();
  return lines.join("\n");
}
