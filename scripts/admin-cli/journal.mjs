import { appendFileSync, readFileSync, truncateSync } from "node:fs";
import { check } from "./core.mjs";

export function resumeJournal(file, header) {
  const contents = readFileSync(file, "utf8");
  const [first, ...lines] = contents.trimEnd().split("\n");
  check(first === JSON.stringify(header), "resume target or inputs changed");
  const done = new Set();
  for (const [index, line] of lines.entries()) {
    let entry;
    try {
      entry = JSON.parse(line);
    } catch (error) {
      if (index !== lines.length - 1) throw error;
      // Remove an interrupted append so the next resume can parse new records.
      const prefix = contents.slice(0, contents.lastIndexOf(line));
      truncateSync(file, Buffer.byteLength(prefix));
      return done;
    }
    if (entry.done) done.add(entry.id);
  }
  if (!contents.endsWith("\n")) appendFileSync(file, "\n");
  return done;
}
