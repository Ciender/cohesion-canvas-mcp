import assert from "node:assert/strict";
import { navigationUiMethods } from "../src/legacy/navigation.mjs";

let paneSelector = "";
let requestedView = "";
let dropdownClicked = false;
let optionClicked = false;

const dropdown = { click: async () => { dropdownClicked = true; } };
const option = { click: async () => { optionClicked = true; } };
const paneRoot = {
  getByRole: () => dropdown,
  locator: () => dropdown,
};
const paneRoots = {
  count: async () => 2,
  nth: () => paneRoot,
};
const page = {
  locator: (selector) => {
    if (selector.includes("app-workspace-panel")) {
      paneSelector = selector;
      return paneRoots;
    }
    if (selector === ".p-select-option") {
      return { filter: ({ hasText }) => {
        requestedView = hasText;
        return option;
      } };
    }
    return {};
  },
  getByRole: () => ({}),
  getByText: () => ({}),
};
let firstVisibleCall = 0;
const result = await navigationUiMethods.selectView.call({
  ensurePage: async () => page,
  firstVisible: async (locators) => {
    firstVisibleCall += 1;
    return firstVisibleCall === 1 ? dropdown : locators[0];
  },
}, { pane: 2, view: "Cross Section" });

assert.match(paneSelector, /app-workspace-panel/);
assert.equal(requestedView, "Cross Section");
assert.equal(dropdownClicked, true);
assert.equal(optionClicked, true);
assert.deepEqual(result, { pane: 2, view: "Cross Section" });

process.stdout.write(JSON.stringify({
  ok: true,
  paneScoped: true,
  primeNgOptionSelected: true,
}, null, 2));
