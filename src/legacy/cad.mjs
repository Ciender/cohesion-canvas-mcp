import path from "node:path";
import { listColladaGeometryGroups, splitColladaGroups } from "../collada.mjs";
import { normalizeArray, pathExists, sleep } from "./shared.mjs";

const CAD_IMPORT_TYPES = ["Surface", "Production Element"];
const UNSUPPORTED_CAD_EXTENSIONS = new Map([
  [".dwg", "CANVAS 2025.1.0 does not import native DWG files. Convert the drawing to DXF or COLLADA DAE before importing."],
]);

function normalizeCadImportType(value, fieldName) {
  const normalized = String(value);
  if (!CAD_IMPORT_TYPES.includes(normalized)) {
    throw new Error(`${fieldName} must be Surface or Production Element: ${normalized}`);
  }
  return normalized;
}

function uniqueNames(value) {
  return [...new Set(normalizeArray(value).map((item) => String(item)))];
}

export function installSequentialSurfaceImportCompatibility(mace) {
  const marker = "__canvasMcpSequentialSurfaceImportV2";
  if (
    !mace
    || typeof mace.addSurfaces !== "function"
    || typeof mace.model?.addSurface !== "function"
    || typeof mace.model?.removeSurface !== "function"
    || typeof mace.surfaces?.set !== "function"
  ) {
    return {
      available: false,
      installed: false,
      reason: "The CANVAS MACE runtime does not expose the required surface interfaces.",
    };
  }
  if (mace.addSurfaces[marker]) {
    return { available: true, installed: false, mode: "sequential-addSurface", alreadyInstalled: true };
  }

  const originalAddSurfaces = mace.addSurfaces.bind(mace);
  const compatibleAddSurfaces = async (entityId, surfaces) => {
    if (!Array.isArray(surfaces)) {
      return originalAddSurfaces(entityId, surfaces);
    }
    if (surfaces.length === 0) {
      throw new Error(
        "CANVAS generated no acoustic surfaces for this import group. Check face normals and use Invert Normals before importing.",
      );
    }

    const createdIds = [];
    try {
      for (const surface of surfaces) createdIds.push(await mace.model.addSurface(surface));
      mace.surfaces.set(entityId, createdIds);
      return createdIds;
    } catch (error) {
      await Promise.allSettled(createdIds.map((id) => mace.model.removeSurface(id)));
      throw error;
    }
  };
  Object.defineProperty(compatibleAddSurfaces, marker, { value: true });
  mace.addSurfaces = compatibleAddSurfaces;
  return { available: true, installed: true, mode: "sequential-addSurface", alreadyInstalled: false };
}

export function createCadImportPlan({
  availableGroups,
  importType,
  includedGroups,
  excludedGroups = [],
  groupTypes = {},
}) {
  const available = uniqueNames(availableGroups);
  if (available.length === 0) throw new Error("The CAD import contains no grouped items that CANVAS can import.");

  const defaultType = normalizeCadImportType(importType ?? "Surface", "import_type");
  const includeList = includedGroups === undefined || includedGroups === null
    ? null
    : uniqueNames(includedGroups);
  const excludeList = uniqueNames(excludedGroups);
  const conflicts = includeList?.filter((group) => excludeList.includes(group)) ?? [];
  if (conflicts.length > 0) {
    throw new Error(`Groups cannot be both included and excluded: ${conflicts.join(", ")}`);
  }

  const normalizedGroupTypes = Object.fromEntries(
    Object.entries(groupTypes ?? {}).map(([group, type]) => [
      String(group),
      normalizeCadImportType(type, `group_types.${group}`),
    ]),
  );
  const requestedGroups = uniqueNames([
    ...(includeList ?? []),
    ...excludeList,
    ...Object.keys(normalizedGroupTypes),
  ]);
  const missingGroups = requestedGroups.filter((group) => !available.includes(group));
  if (missingGroups.length > 0) {
    throw new Error(`Imported CAD groups were not found: ${missingGroups.join(", ")}. Available: ${available.join(", ")}`);
  }

  const included = available.filter((group) => (
    includeList === null ? !excludeList.includes(group) : includeList.includes(group)
  ));
  if (included.length === 0) throw new Error("The CAD import plan excludes every available group.");

  const effectiveTypes = Object.fromEntries(
    included.map((group) => [group, normalizedGroupTypes[group] ?? defaultType]),
  );
  const groupsByType = Object.fromEntries(
    CAD_IMPORT_TYPES.map((type) => [
      type,
      included.filter((group) => effectiveTypes[group] === type),
    ]),
  );
  const activeTypes = CAD_IMPORT_TYPES.filter((type) => groupsByType[type].length > 0);

  return {
    availableGroups: available,
    defaultType,
    includedGroups: included,
    excludedGroups: available.filter((group) => !included.includes(group)),
    effectiveTypes,
    groupsByType,
    activeTypes,
    mixedTypes: activeTypes.length > 1,
  };
}

export const cadUiMethods = {
  async ensureSurfaceImportCompatibility() {
    const page = await this.ensurePage();
    const maceHandle = await page.evaluateHandle(() => globalThis.mace);
    try {
      return await maceHandle.evaluate(installSequentialSurfaceImportCompatibility);
    } finally {
      await maceHandle.dispose();
    }
  },

  async openCadImportWizard(cadPath) {
    const page = await this.ensurePage();
    let startupImport = await this.firstVisible(
      [
        page.getByRole("button", { name: "Import CAD", exact: true }),
        page.locator("button").filter({ hasText: "Import CAD" }),
      ],
      1200,
    );
    if (!startupImport) {
      await this.switchActivity({ activity: "Venue" }).catch(() => {});
      startupImport = await this.firstVisible(
        [
          page.getByRole("button", { name: "Import CAD", exact: true }),
          page.locator("button").filter({ hasText: "Import CAD" }),
        ],
        600,
      );
    }
    let clicked;
    if (startupImport) {
      await startupImport.click();
      clicked = { clicked: "Import CAD", source: "project-home" };
    } else {
      await this.openMainMenu();
      const importMenuItem = await this.firstVisible(
        [page.getByRole("menuitem", { name: "Import", exact: true })],
        2500,
      );
      if (!importMenuItem) throw new Error("CANVAS Import menu item was not found.");
      await importMenuItem.hover();
      await sleep(250);
      let cadMenuItem = await this.firstVisible([page.getByRole("menuitem", { name: /^CAD\s/i })], 600);
      if (!cadMenuItem) {
        await importMenuItem.click();
        await sleep(250);
        cadMenuItem = await this.firstVisible([page.getByRole("menuitem", { name: /^CAD\s/i })], 2500);
      }
      if (!cadMenuItem) throw new Error("CANVAS CAD import menu item was not found.");
      const cadLabel = (await cadMenuItem.innerText()).trim();
      await cadMenuItem.click();
      clicked = { clicked: cadLabel, source: "main-menu" };
    }

    const dialog = await this.completeNativeFileDialog(cadPath, "Open", 30_000);
    const importTool = await this.firstVisible(
      [
        page.getByRole("tab", { name: "IMPORT SURFACE", exact: false }),
        page.getByRole("tab", { name: "IMPORT SETTINGS", exact: false }),
      ],
      10_000,
    );
    if (!importTool) {
      const pageText = (await page.locator("body").innerText().catch(() => "")).slice(0, 1200);
      throw new Error(`CANVAS Import CAD Tool did not appear after selecting the file. Current UI: ${pageText}`);
    }
    return { clicked, dialog };
  },

  async selectCadImportOption(selector, option) {
    const page = await this.ensurePage();
    const dropdown = page.locator(`${selector} [role="combobox"]`);
    await dropdown.waitFor({ state: "visible" });
    const current = (await dropdown.innerText().catch(() => "")).trim();
    if (current === option) return { selector, option, changed: false };
    await dropdown.click();
    const choice = await this.firstVisible(
      [
        page.getByRole("option", { name: option, exact: true }),
        page.getByRole("option", { name: option, exact: false }),
      ],
      3500,
    );
    if (!choice) throw new Error(`CANVAS import option was not found: ${option}`);
    await choice.click();
    return { selector, option, changed: true, previous: current || null };
  },

  async setCadImportDefaults({ importType, units }) {
    const page = await this.ensurePage();
    const settingsTab = await this.firstVisible(
      [
        page.getByRole("tab", { name: "IMPORT SETTINGS", exact: false }),
        page.getByText("IMPORT SETTINGS", { exact: true }),
      ],
      2500,
    );
    if (!settingsTab) throw new Error("CANVAS Import Settings tab was not found.");
    await settingsTab.click();

    const unitNames = {
      millimeter: "MilliMeter",
      centimeter: "Centimeter",
      meter: "Meter",
      inch: "Inch",
      foot: "Foot",
    };
    return {
      importType: await this.selectCadImportOption("#importType", importType),
      units: units ? await this.selectCadImportOption("#importUnits", unitNames[units] ?? units) : null,
    };
  },

  async getCadImportGroups() {
    const page = await this.ensurePage();
    const surfaceTab = await this.firstVisible(
      [
        page.getByRole("tab", { name: "IMPORT SURFACE", exact: false }),
        page.getByText("IMPORT SURFACE", { exact: true }),
      ],
      2500,
    );
    if (!surfaceTab) throw new Error("CANVAS Import Surface tab was not found.");
    await surfaceTab.click();

    let groupItems = page.locator('[role="treeitem"][aria-level="2"]');
    if (await groupItems.count() === 0) {
      const rootToggles = page.locator('[role="treeitem"][aria-level="1"] > .p-tree-node-content > .p-tree-node-toggle-button');
      const rootToggleCount = await rootToggles.count();
      if (rootToggleCount === 0) throw new Error("Imported CAD group tree could not be expanded.");
      await rootToggles.nth(0).click();
      await sleep(200);
      groupItems = page.locator('[role="treeitem"][aria-level="2"]');
    }
    const availableGroups = (await groupItems.evaluateAll(
      (items) => items.map((item) => item.getAttribute("aria-label") ?? ""),
    )).filter(Boolean);
    if (availableGroups.length === 0) {
      throw new Error("The CAD file has no grouped geometry. CANVAS imports only grouped items.");
    }
    return availableGroups;
  },

  async cadImportGroupContent(group) {
    const page = await this.ensurePage();
    const item = page.getByRole("treeitem", { name: group, exact: true });
    const itemCount = await item.count();
    if (itemCount !== 1) throw new Error(`Expected one imported CAD group named ${group}, found ${itemCount}.`);
    const content = item.locator(":scope > .p-tree-node-content");
    await content.click();
    return content;
  },

  async setCadGroupIncluded(group, desiredIncluded) {
    const content = await this.cadImportGroupContent(group);
    const toggles = content.locator(
      'p-togglebutton:has(.icon-import-included), p-togglebutton:has(.icon-import-excluded)',
    );
    const toggleCount = await toggles.count();
    if (toggleCount !== 1) {
      throw new Error(`Expected one include/exclude toggle for CAD group ${group}, found ${toggleCount}.`);
    }
    const toggle = toggles.nth(0);
    let included = (await toggle.locator(".icon-import-included").count()) > 0;
    if (included !== desiredIncluded) {
      await toggle.click();
      await sleep(120);
      included = (await toggle.locator(".icon-import-included").count()) > 0;
    }
    if (included !== desiredIncluded) throw new Error(`Could not set CAD group inclusion for ${group}.`);
    return { group, included };
  },

  async findCadGroupTypeToggle(group) {
    const content = await this.cadImportGroupContent(group);
    const controls = content.locator("p-togglebutton");
    const controlCount = Math.min(await controls.count(), 8);
    for (let index = 0; index < controlCount; index += 1) {
      const control = controls.nth(index);
      const html = (await control.evaluate((element) => element.outerHTML)).toLowerCase();
      if (/icon-eye-(?:open|closed)|icon-import-(?:included|excluded)|icon-simulation-(?:visible|hidden)/.test(html)) {
        continue;
      }
      if (/surface|production|hex/.test(html) || controlCount >= 3) return control;
    }
    return null;
  },

  async toggleCadGroupType(group, fromType, toType) {
    if (fromType === toType) return { group, type: toType, changed: false };
    const toggle = await this.findCadGroupTypeToggle(group);
    if (!toggle) return null;
    const before = await toggle.evaluate((element) => ({
      pressed: element.getAttribute("aria-pressed"),
      html: element.innerHTML,
    }));
    await toggle.click();
    await sleep(120);
    const after = await toggle.evaluate((element) => ({
      pressed: element.getAttribute("aria-pressed"),
      html: element.innerHTML,
    }));
    if (before.pressed === after.pressed && before.html === after.html) {
      throw new Error(`The Surface / Production Element toggle did not change for CAD group ${group}.`);
    }
    return { group, type: toType, changed: true, previousType: fromType };
  },

  async applyCadImportPlan(plan, { defaultType, finish }) {
    const inclusion = [];
    if (plan.excludedGroups.length > 0) {
      for (const group of plan.availableGroups) {
        inclusion.push(await this.setCadGroupIncluded(group, plan.includedGroups.includes(group)));
      }
    }

    const classifications = [];
    for (const group of plan.includedGroups) {
      const desiredType = plan.effectiveTypes[group];
      if (desiredType === defaultType) {
        classifications.push({ group, type: desiredType, changed: false });
        continue;
      }
      const changed = await this.toggleCadGroupType(group, defaultType, desiredType);
      if (!changed) return { supportsGroupTypeToggle: false, inclusion, classifications };
      classifications.push(changed);
    }

    let completed = null;
    if (finish) completed = await this.clickByNames(["Import", "Send to Editor", "Finish", "Done"]);
    await sleep(500);
    return {
      supportsGroupTypeToggle: true,
      inclusion,
      classifications,
      completed,
    };
  },

  async cancelCadImport() {
    const page = await this.ensurePage();
    const cancel = page.getByRole("button", { name: "Cancel", exact: true });
    const count = await cancel.count();
    if (count !== 1) throw new Error(`Expected one Cancel button in the Import CAD Tool, found ${count}.`);
    await cancel.click();
    await sleep(250);
    return { cancelled: true };
  },

  async runCadImportPass({ cadPath, units, importType, includedGroups, finish }) {
    const surfaceCompatibility = importType === "Surface"
      ? await this.ensureSurfaceImportCompatibility()
      : null;
    if (surfaceCompatibility && !surfaceCompatibility.available) {
      throw new Error(surfaceCompatibility.reason);
    }
    const opened = await this.openCadImportWizard(cadPath);
    const availableGroups = await this.getCadImportGroups();
    const plan = createCadImportPlan({
      availableGroups,
      importType,
      includedGroups,
    });
    const settings = await this.setCadImportDefaults({ importType, units });
    await this.getCadImportGroups();
    const applied = await this.applyCadImportPlan(plan, { defaultType: importType, finish });
    return { surfaceCompatibility, opened, settings, plan, applied };
  },

  async importCad({
    path: cadPath,
    units,
    import_type,
    included_groups,
    excluded_groups = [],
    group_types = {},
    preserve_groups = false,
    finish = true,
  }) {
    if (!path.isAbsolute(cadPath)) throw new Error(`CAD path must be absolute: ${cadPath}`);
    if (!(await pathExists(cadPath))) throw new Error(`CAD file not found: ${cadPath}`);
    const extension = path.extname(cadPath).toLowerCase();
    if (UNSUPPORTED_CAD_EXTENSIONS.has(extension)) {
      throw new Error(UNSUPPORTED_CAD_EXTENSIONS.get(extension));
    }

    if (preserve_groups) {
      if (path.extname(cadPath).toLowerCase() !== ".dae") {
        throw new Error("preserve_groups currently supports COLLADA .dae files only.");
      }
      const availableGroups = await listColladaGeometryGroups(cadPath);
      const plan = createCadImportPlan({
        availableGroups,
        importType: import_type,
        includedGroups: included_groups,
        excludedGroups: excluded_groups,
        groupTypes: group_types,
      });
      if (!finish && plan.includedGroups.length > 1) {
        throw new Error("preserve_groups requires finish=true when more than one COLLADA group is imported.");
      }
      const split = await splitColladaGroups(cadPath, plan.includedGroups);
      const passes = [];
      for (const group of plan.includedGroups) {
        passes.push({
          group,
          type: plan.effectiveTypes[group],
          result: await this.runCadImportPass({
            cadPath: split.files[group],
            units,
            importType: plan.effectiveTypes[group],
            includedGroups: undefined,
            finish,
          }),
        });
      }
      return {
        path: cadPath,
        strategy: "split-collada-groups",
        plan,
        derivedFiles: split,
        passes,
      };
    }

    const opened = await this.openCadImportWizard(cadPath);
    const availableGroups = await this.getCadImportGroups();
    const plan = createCadImportPlan({
      availableGroups,
      importType: import_type,
      includedGroups: included_groups,
      excludedGroups: excluded_groups,
      groupTypes: group_types,
    });
    const defaultType = plan.activeTypes.length === 1 ? plan.activeTypes[0] : plan.defaultType;
    const settings = await this.setCadImportDefaults({ importType: defaultType, units });
    await this.getCadImportGroups();
    const applied = await this.applyCadImportPlan(plan, { defaultType, finish });

    if (applied.supportsGroupTypeToggle) {
      return {
        path: cadPath,
        strategy: "single-pass",
        opened,
        settings,
        plan,
        applied,
      };
    }

    await this.cancelCadImport();
    if (!finish) {
      throw new Error(
        "This CANVAS version does not expose the documented per-group Surface / Production Element toggle. "
        + "Set finish=true so the MCP can perform the required import passes automatically.",
      );
    }

    const passes = [];
    for (const type of plan.activeTypes) {
      passes.push(await this.runCadImportPass({
        cadPath,
        units,
        importType: type,
        includedGroups: plan.groupsByType[type],
        finish: true,
      }));
    }
    return {
      path: cadPath,
      strategy: "multi-pass-compatibility",
      reason: "The installed CANVAS UI lacks the User Guide's per-group type toggle.",
      opened,
      plan,
      passes,
    };
  }
};
