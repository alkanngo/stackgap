import { StringDecoder } from "node:string_decoder";
import yauzl from "yauzl";

/** Calls `onLine` for every non-empty line of every entry, without unpacking to disk. */
export async function eachZipLine(path: string, onLine: (line: string) => void): Promise<void> {
  const zip = await yauzl.openPromise(path, { lazyEntries: true, autoClose: false });
  try {
    for await (const entry of zip.eachEntry()) {
      const stream = await zip.openReadStreamPromise(entry);
      const decoder = new StringDecoder("utf8");
      let rest = "";
      for await (const chunk of stream) {
        const lines = (rest + decoder.write(chunk as Buffer)).split("\n");
        rest = lines.pop() ?? "";
        for (const line of lines) if (line.trim()) onLine(line);
      }
      rest += decoder.end();
      if (rest.trim()) onLine(rest);
    }
  } finally {
    zip.close();
  }
}
