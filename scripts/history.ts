import { aggregate } from "../src/history/aggregate";
import { downloadHistory } from "../src/history/download";

const [command] = process.argv.slice(2);
const log = (line: string) => console.log(line);

if (command === "download") {
  await downloadHistory(log);
} else if (command === "aggregate") {
  await aggregate(log);
} else if (command === "load") {
  await import("./history-load");
} else {
  console.error("usage: history <download|aggregate|load>");
  process.exit(1);
}
