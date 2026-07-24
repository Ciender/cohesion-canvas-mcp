import assert from "node:assert/strict";
import { simulationUiMethods } from "../src/legacy/simulation.mjs";

let evaluateCount = 0;
let visibilityReadSource = "";
const page = {
  evaluate: async (operation) => {
    evaluateCount += 1;
    if (evaluateCount === 1) {
      return {
        commands: ["FullMapping", "RecalculateMap"],
        shortcuts: ["F", "V"],
        fullMapAccepted: true,
        recalculateAccepted: true,
      };
    }
    visibilityReadSource = operation.toString();
    return evaluateCount === 2
      ? { spinner: true, stopping: false }
      : { spinner: false, stopping: false };
  },
  locator: () => ({ innerText: async () => "" }),
};
const context = {
  switchActivity: async () => ({ activity: "SYSTEM" }),
  ensurePage: async () => page,
};

const result = await simulationUiMethods.calculateMap.call(context, { timeout_ms: 3000 });
assert.equal(result.completed, true);
assert.equal(result.observedBusy, true);
assert.equal(result.dispatched.recalculateAccepted, true);
assert.match(visibilityReadSource, /checkVisibility/);

const mapSelectors = [];
let mapVisibilityClicks = 0;
const mapButton = {
  getAttribute: async (name) => name === "aria-pressed" ? "true" : null,
  click: async () => { mapVisibilityClicks += 1; },
};
const mapPage = {
  getByRole: () => ({}),
  locator: (selector) => {
    mapSelectors.push(selector);
    return selector.includes("icon-simulation-visible-big") ? mapButton : {};
  },
};
const mapResult = await simulationUiMethods.setMapDisplay.call({
  switchActivity: async () => ({ activity: "SYSTEM" }),
  ensurePage: async () => mapPage,
  firstVisible: async (locators) => locators.find((locator) => locator === mapButton) ?? null,
}, { visible: true });
assert.equal(mapResult.visible.previous, true);
assert.equal(mapVisibilityClicks, 0);
assert.ok(mapSelectors.includes("p-togglebutton:has(.icon-simulation-visible-big)"));
assert.ok(mapSelectors.includes("p-togglebutton:has(.icon-simulation-hidden-big)"));

process.stdout.write(JSON.stringify({
  ok: true,
  rendererCommands: result.dispatched.commands,
  visibilityAwareSettling: true,
  iconOnlyMapVisibility: true,
}, null, 2));
