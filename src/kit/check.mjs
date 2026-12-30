// Is this copy of the kit whole and unchanged? node check.mjs, or in a test:
//   import { wrong } from "../src/kit/check.mjs"; expect(wrong()).toEqual([])
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const at = name => new URL(name, import.meta.url);
const sum = name => createHash("sha256").update(readFileSync(at(name))).digest("hex");
const files = () => readdirSync(at("."), { recursive: true }).map(name => String(name).replaceAll("\\", "/"))
  .filter(name => /\.(ts|mjs|txt)$/.test(name)).sort();

/** One line for each file that is missing, changed or too many; empty when all is well. */
export function wrong() {
  const lock = new Map(readFileSync(at("kit.lock"), "utf8").trim().split("\n").map(line => [line.slice(66), line.slice(0, 64)]));
  const here = new Set(files());
  return [
    ...[...lock].filter(([name]) => !here.has(name)).map(([name]) => `${name} is missing`),
    ...[...here].filter(name => !lock.has(name)).map(name => `${name} is not of the kit`),
    ...[...here].filter(name => lock.has(name) && lock.get(name) !== sum(name)).map(name => `${name} was changed`),
  ];
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  if (process.argv[2] === "--lock") writeFileSync(at("kit.lock"), files().map(name => `${sum(name)}  ${name}\n`).join(""));
  const found = wrong();
  console.log(found.length ? found.join("\n") : "The kit is whole.");
  process.exitCode = found.length ? 1 : 0;
}
