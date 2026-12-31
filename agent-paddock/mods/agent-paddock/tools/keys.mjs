// Read Herdr settings and print the merged bindings to stdout.
import { readFileSync } from "node:fs";
import { mergeKeys } from "../core/keys.js";

try {
  const path = process.argv[2];
  if (!path) throw new Error("Usage: node keys.mjs <existing keys.json>");
  const existing = JSON.parse(readFileSync(path, "utf8"));
  if (!existing || Array.isArray(existing) || typeof existing !== "object" ||
      Object.values(existing).some((v) => !v || Array.isArray(v) || typeof v !== "object")) {
    throw new Error("The existing keys.json is invalid.");
  }
  const packageData = JSON.parse(readFileSync(new URL("../keys.json", import.meta.url), "utf8"));
  const { result, skipped } = mergeKeys(existing, packageData);
  for (const { section, key } of skipped) console.error(`${section} / ${key}: existing binding kept`);
  console.log(JSON.stringify(result, null, 2));
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
