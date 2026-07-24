import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { projectUiMethods } from "../src/legacy/project.mjs";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const projectPath = path.join(testDir, "..", "package.json");
const calls = [];
const projectHome = { kind: "project-home" };
const browseButton = {
  kind: "browse",
  click: async () => calls.push("browse.click"),
};
const page = {
  getByText: (name) => ({ kind: name }),
  getByRole: (_role, options) => ({ kind: options.name }),
  waitForFunction: async (_predicate, expected) => calls.push(`wait:${expected}`),
};
const context = {
  hasUnsavedMarker: async () => false,
  ensurePage: async () => page,
  firstVisible: async (locators) => {
    const kind = locators[0]?.kind;
    if (kind === "PROJECT HOME") return projectHome;
    if (kind === "Browse") return browseButton;
    return null;
  },
  menuCommand: async () => {
    throw new Error("Project Home should not be reopened when it is already visible.");
  },
  completeNativeFileDialog: async (filePath, action) => {
    calls.push(`dialog:${action}:${filePath}`);
    return { action, path: filePath };
  },
  optionalClick: async () => null,
  inspectUi: async () => ({ title: "Cohesion Canvas" }),
};

const result = await projectUiMethods.openProject.call(context, { path: projectPath });

assert.equal(result.command.clicked, "Browse");
assert.equal(result.command.location, "Project Home");
assert.equal(result.command.navigation, null);
assert.deepEqual(calls, [
  "browse.click",
  `dialog:Open:${projectPath}`,
  `wait:${path.basename(projectPath)}`,
]);

process.stdout.write(JSON.stringify({ ok: true, projectHomeEntry: "Browse" }, null, 2));
