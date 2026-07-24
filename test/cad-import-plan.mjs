import assert from "node:assert/strict";
import { createCadImportPlan } from "../src/canvas-controller.mjs";
import { cadUiMethods, installSequentialSurfaceImportCompatibility } from "../src/legacy/cad.mjs";
import { projectUiMethods } from "../src/legacy/project.mjs";

const groups = [
  "Housing_Windows",
  "Housing_Ceiling",
  "Housing_Floor",
  "Housing_Walls",
];

const mixed = createCadImportPlan({
  availableGroups: groups,
  importType: "Production Element",
  groupTypes: {
    Housing_Floor: "Surface",
  },
});

assert.equal(mixed.defaultType, "Production Element");
assert.equal(mixed.mixedTypes, true);
assert.deepEqual(mixed.groupsByType.Surface, ["Housing_Floor"]);
assert.deepEqual(mixed.groupsByType["Production Element"], [
  "Housing_Windows",
  "Housing_Ceiling",
  "Housing_Walls",
]);

const filtered = createCadImportPlan({
  availableGroups: groups,
  includedGroups: ["Housing_Floor", "Housing_Walls"],
  excludedGroups: [],
  groupTypes: {
    Housing_Walls: "Production Element",
  },
});

assert.deepEqual(filtered.includedGroups, ["Housing_Floor", "Housing_Walls"]);
assert.deepEqual(filtered.excludedGroups, ["Housing_Windows", "Housing_Ceiling"]);
assert.equal(filtered.effectiveTypes.Housing_Floor, "Surface");
assert.equal(filtered.effectiveTypes.Housing_Walls, "Production Element");

assert.throws(
  () => createCadImportPlan({
    availableGroups: groups,
    includedGroups: ["Housing_Floor"],
    excludedGroups: ["Housing_Floor"],
  }),
  /both included and excluded/,
);

assert.throws(
  () => createCadImportPlan({
    availableGroups: groups,
    groupTypes: { Missing_Group: "Surface" },
  }),
  /Imported CAD groups were not found/,
);

assert.throws(
  () => createCadImportPlan({
    availableGroups: groups,
    groupTypes: { Housing_Floor: "Audience Area" },
  }),
  /must be Surface or Production Element/,
);

const calls = [];
let nextSurfaceId = 100;
const mace = {
  model: {
    async addSurface(surface) {
      calls.push(["add", surface.name]);
      return nextSurfaceId++;
    },
    async removeSurface(id) {
      calls.push(["remove", id]);
    },
  },
  surfaces: new Map(),
  async addSurfaces(entityId, surfaces) {
    calls.push(["original", entityId, surfaces.length]);
  },
};

assert.deepEqual(installSequentialSurfaceImportCompatibility(mace), {
  available: true,
  installed: true,
  mode: "sequential-addSurface",
  alreadyInstalled: false,
});
await mace.addSurfaces("single", [{ name: "one" }]);
assert.deepEqual(calls, [["add", "one"]]);
assert.deepEqual(mace.surfaces.get("single"), [100]);

calls.length = 0;
await mace.addSurfaces("floor", [{ name: "a" }, { name: "b" }, { name: "c" }]);
assert.deepEqual(calls, [["add", "a"], ["add", "b"], ["add", "c"]]);
assert.deepEqual(mace.surfaces.get("floor"), [101, 102, 103]);
assert.equal(installSequentialSurfaceImportCompatibility(mace).alreadyInstalled, true);

calls.length = 0;
await mace.addSurfaces("legacy", { name: "not-an-array" });
assert.deepEqual(calls, [["original", "legacy", undefined]]);

await assert.rejects(
  mace.addSurfaces("empty", []),
  /generated no acoustic surfaces/,
);
assert.equal(mace.surfaces.has("empty"), false);

const rollbackCalls = [];
const failingMace = {
  model: {
    async addSurface(surface) {
      if (surface.name === "bad") throw new Error("surface rejected");
      rollbackCalls.push(["add", surface.name]);
      return 501;
    },
    async removeSurface(id) {
      rollbackCalls.push(["remove", id]);
    },
  },
  surfaces: new Map(),
  async addSurfaces() {},
};
installSequentialSurfaceImportCompatibility(failingMace);
await assert.rejects(
  failingMace.addSurfaces("bad-floor", [{ name: "ok" }, { name: "bad" }]),
  /surface rejected/,
);
assert.deepEqual(rollbackCalls, [["add", "ok"], ["remove", 501]]);
assert.equal(failingMace.surfaces.has("bad-floor"), false);

assert.equal(installSequentialSurfaceImportCompatibility({}).available, false);

let selectedMainMenuSelector = null;
let mainMenuClicked = false;
const mainMenuButton = {
  async click() {
    mainMenuClicked = true;
  },
};
const mainMenuPage = {
  getByRole() {
    return { kind: "menuitem" };
  },
  locator(selector) {
    selectedMainMenuSelector = selector;
    return { kind: "button" };
  },
};
let mainMenuProbe = 0;
const mainMenuResult = await projectUiMethods.openMainMenu.call({
  async ensurePage() {
    return mainMenuPage;
  },
  async firstVisible() {
    mainMenuProbe += 1;
    return mainMenuProbe === 1 ? null : mainMenuButton;
  },
  async clickByNames() {
    throw new Error("The named-command fallback should not run.");
  },
});
assert.equal(selectedMainMenuSelector, "button:has(.icon-gutter-triple):not([disabled])");
assert.equal(mainMenuClicked, true);
assert.equal(mainMenuResult.selector, ".icon-gutter-triple");

let startupImportClicked = false;
let switchedActivity = false;
const startupImportButton = {
  async click() {
    startupImportClicked = true;
  },
};
const cadPage = {
  getByRole() {
    return { kind: "role" };
  },
  locator() {
    return {
      filter() {
        return { kind: "filtered" };
      },
    };
  },
};
let cadProbe = 0;
const startupResult = await cadUiMethods.openCadImportWizard.call({
  async ensurePage() {
    return cadPage;
  },
  async firstVisible() {
    cadProbe += 1;
    return cadProbe === 1 ? startupImportButton : { kind: "import-tab" };
  },
  async switchActivity() {
    switchedActivity = true;
  },
  async completeNativeFileDialog(filePath, action) {
    return { path: filePath, action };
  },
}, "C:\\Models\\housing.dae");
assert.equal(startupImportClicked, true);
assert.equal(switchedActivity, false);
assert.equal(startupResult.clicked.source, "project-home");

process.stdout.write(JSON.stringify({ ok: true, cases: 12 }, null, 2));
