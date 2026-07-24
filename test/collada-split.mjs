import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listColladaGeometryGroups, splitColladaGroups } from "../src/collada.mjs";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const fixture = path.join(testDir, "fixtures", "grouped.dae");
const outputDir = await mkdtemp(path.join(tmpdir(), "canvas-mcp-collada-"));

try {
  assert.deepEqual(await listColladaGeometryGroups(fixture), ["Floor", "Walls"]);
  const bomFixture = path.join(outputDir, "grouped-with-bom.dae");
  await writeFile(bomFixture, `\uFEFF${await readFile(fixture, "utf8")}`, "utf8");
  assert.deepEqual(await listColladaGeometryGroups(bomFixture), ["Floor", "Walls"]);
  const split = await splitColladaGroups(fixture, ["Floor", "Walls"], outputDir);
  const floor = await readFile(split.files.Floor, "utf8");
  const walls = await readFile(split.files.Walls, "utf8");

  assert.match(floor, /name="Floor"/);
  assert.doesNotMatch(floor, /name="Walls"/);
  assert.match(walls, /name="Walls"/);
  assert.doesNotMatch(walls, /name="Floor"/);
  process.stdout.write(JSON.stringify({ ok: true, groups: Object.keys(split.files) }, null, 2));
} finally {
  await rm(outputDir, { recursive: true, force: true });
}
