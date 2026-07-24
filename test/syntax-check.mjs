import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const sourceDir = path.join(testDir, "..", "src");

async function collectModules(directory, output = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const filePath = path.join(directory, entry.name);
    if (entry.isDirectory()) await collectModules(filePath, output);
    else if (entry.name.endsWith(".mjs")) output.push(filePath);
  }
  return output;
}

const modules = (await collectModules(sourceDir)).sort();
for (const filePath of modules) {
  const result = spawnSync(process.execPath, ["--check", filePath], { encoding: "utf8" });
  assert.equal(result.status, 0, `${filePath}\n${result.stderr || result.stdout}`);
}

process.stdout.write(JSON.stringify({ ok: true, checkedModules: modules.length }, null, 2));
