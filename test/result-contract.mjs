import assert from "node:assert/strict";
import { uiFallbackResult } from "../src/core/result.mjs";

const context = {
  project: {
    getState: async () => ({ activity: "venue", visibleTree: [{ name: "Example" }] }),
  },
};

const unverified = await uiFallbackResult(
  context,
  "canvas_example",
  { name: "Example" },
  async () => ({ clicked: "Create" }),
);
assert.equal(unverified.execution.mode, "ui-fallback");
assert.equal(unverified.execution.verified, false);
assert.equal(unverified.execution.persisted, "unknown");
assert.equal(unverified.actual.verification.available, false);
assert.ok(unverified.actual.readback);
assert.match(unverified.warnings.join(" "), /diagnostic only/i);

const verified = await uiFallbackResult(
  context,
  "canvas_example_verified",
  { name: "Example" },
  async () => ({ action: "Create" }),
  { verify: ({ readback }) => ({ matches: readback.visibleTree.some((item) => item.name === "Example") }) },
);
assert.equal(verified.execution.verified, true);
assert.equal(verified.execution.persisted, "project-state");

process.stdout.write(JSON.stringify({ ok: true, fallbackDefaultsToUnverified: true }, null, 2));
