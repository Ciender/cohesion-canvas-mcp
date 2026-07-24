import { readdir } from "node:fs/promises";
import path from "node:path";
import { compactObject, pathExists } from "./shared.mjs";

export const systemUiMethods = {
  async addSourceGroup({ name, members = [] }) {
    await this.switchActivity({ activity: "System" });
    await this.clickByNames(["Add Source Group", "New Source Group"]);
    const configuration = await this.configureFields({ Name: name });
    await this.optionalClick(["Create", "Add", "OK"]);
    const assigned = [];
    for (const member of members) {
      await this.selectComponent({ name: member });
      const result = await this.optionalClick(["Assign to Group", "Add to Group"]);
      if (result) {
        await this.clickByNames([name]);
        assigned.push(member);
      }
    }
    return { name, assigned, configuration };
  },

  async walkFiles(root, extensions, output = []) {
    if (!(await pathExists(root))) return output;
    for (const entry of await readdir(root, { withFileTypes: true })) {
      const fullPath = path.join(root, entry.name);
      if (entry.isDirectory()) await this.walkFiles(fullPath, extensions, output);
      else if (extensions.has(path.extname(entry.name).toLowerCase())) output.push(fullPath);
    }
    return output;
  },

  async listSpeakerModels({ filter } = {}) {
    const maceRoot = path.join(path.dirname(this.canvasExe), "resources", "app", "assets", "mace");
    const files = await this.walkFiles(maceRoot, new Set([".xml", ".bsf"]));
    const lowered = filter?.toLowerCase();
    const items = files
      .map((filePath) => ({
        name: path.basename(filePath, path.extname(filePath)),
        type: path.extname(filePath).slice(1).toUpperCase(),
        vendor: path.basename(path.dirname(filePath)),
        path: filePath,
      }))
      .filter((item) => !lowered || `${item.name} ${item.vendor}`.toLowerCase().includes(lowered))
      .sort((left, right) => left.name.localeCompare(right.name));
    return { maceRoot, count: items.length, items };
  },

  async setControlValue(control, label, value, kind = "auto") {
    if (value === undefined) return null;
    if (kind === "select") return this.selectOption({ control, label, option: String(value), exact: false });
    return this.setField({ control, label, value, type: kind });
  },

  async addSoundSource(args) {
    await this.switchActivity({ activity: "System" });
    const page = await this.ensurePage();
    const beforeTree = await page.locator("[role='treeitem']").evaluateAll(
      (items) => items.map((item) => item.getAttribute("aria-label") ?? "").filter(Boolean),
    );
    const addButton = await this.firstVisible(
      [page.locator("button:has(.icon-add-sources):not([disabled])")],
      2500,
    );
    if (addButton) await addButton.click();
    else await this.clickByNames(["Add Sound Source", "Add Source", "Add Cluster"]);

    const clusterType = args.cluster_type ?? "Point Source";
    await this.clickByNames([clusterType]);
    const model = args.predefined_cluster ?? args.family;
    if (model) await this.clickByNames([model]);

    const dialog = await this.firstVisible(
      [page.getByRole("dialog").filter({ hasText: /CREATE NEW SOURCE/i })],
      5000,
    );
    if (!dialog) throw new Error(`CANVAS did not open the Create New Source dialog for ${model ?? clusterType}.`);
    const nameInput = await this.firstVisible([dialog.locator("input[type='text']")], 1500);
    if (!nameInput) throw new Error("The Create New Source name field was not found.");
    if (args.name !== undefined) await nameInput.fill(String(args.name));
    const createdName = (await nameInput.inputValue()).trim();
    const add = await this.firstVisible(
      [dialog.getByRole("button", { name: "Add", exact: true })],
      1500,
    );
    if (!add) throw new Error("The Create New Source Add button was not found.");
    await add.click();
    await dialog.waitFor({ state: "hidden", timeout: 10_000 });

    const inputs = [
      ["arrangement", "Arrangement", args.arrangement, "select"],
      ["assembly", "Assembly", args.assembly, "select"],
      ["subPreset", "Sub Preset", args.sub_preset, "select"],
      ["arrayStacks", "Array Stacks", args.array_stacks, "select"],
      ["cabinetQuantity", "Cabinet Quantity", args.cabinet_quantity, "select"],
      ["x", "Position X", args.x, "number"],
      ["y", "Position Y", args.y, "number"],
      ["z", "Position Z", args.z, "number"],
      ["rotationX", "Rotation", args.rotation, "number"],
      ["spacing", "Spacing", args.spacing, "number"],
      ["length", "Length", args.length, "number"],
      ["angleAcross", "Angle Across", args.angle_across, "number"],
      ["angleRadius", "Angle Radius", args.angle_radius, "number"],
    ];
    const applied = [];
    const failed = [];
    for (const [control, label, value, kind] of inputs) {
      if (value === undefined) continue;
      try {
        applied.push(await this.setControlValue(control, label, value, kind));
      } catch (error) {
        failed.push({ control, label, error: String(error?.message ?? error) });
      }
    }
    const afterTree = await page.locator("[role='treeitem']").evaluateAll(
      (items) => items.map((item) => item.getAttribute("aria-label") ?? "").filter(Boolean),
    );
    const unsupported = [];
    if (args.create_group === true) unsupported.push("create_group");
    return {
      clusterType,
      model: model ?? null,
      name: createdName,
      createdTreeItems: afterTree.filter((name) => !beforeTree.includes(name)),
      applied,
      failed,
      unsupported,
    };
  },

  async configureSoundSource(args) {
    await this.switchActivity({ activity: "System" });
    await this.selectComponent({ name: args.name });
    await this.optionalClick(["Setup"]);
    const fields = {
      Name: args.new_name,
      "Position X": args.x,
      "Position Y": args.y,
      "Position Z": args.z,
      Rotation: args.rotation,
      Pitch: args.pitch,
      Roll: args.roll,
      Mounting: args.mounting,
      ...(args.fields ?? {}),
    };
    return { name: args.name, ...(await this.configureFields(compactObject(fields))) };
  },

  async setSourceProcessing(args) {
    await this.switchActivity({ activity: "System" });
    await this.selectComponent({ name: args.name });
    await this.clickByNames(["Processing"]);
    const fields = {
      Gain: args.gain_db,
      Delay: args.delay_ms,
      Mute: args.mute,
      Polarity: args.polarity,
      ...(args.fields ?? {}),
    };
    return { name: args.name, ...(await this.configureFields(compactObject(fields))) };
  },

  async setEnclosureAngles({ name, angles }) {
    await this.switchActivity({ activity: "System" });
    await this.selectComponent({ name });
    await this.clickByNames(["Enclosures"]);
    const page = await this.ensurePage();
    const candidates = page.locator("input[type='number']:visible");
    const count = await candidates.count();
    if (count < angles.length) throw new Error(`Only ${count} visible enclosure numeric inputs were found for ${angles.length} requested angles.`);
    for (let index = 0; index < angles.length; index += 1) {
      const input = candidates.nth(index);
      await input.fill(String(angles[index]));
      await input.press("Tab").catch(() => {});
    }
    return { name, angles, updated: angles.length };
  },

  async mirrorSource({ name, axis }) {
    await this.switchActivity({ activity: "System" });
    await this.selectComponent({ name });
    await this.clickByNames(["Mirror Source", "Mirror"]);
    if (axis) await this.optionalClick([axis, `Mirror ${axis}`]);
    await this.optionalClick(["Apply", "OK", "Create"]);
    return { name, axis: axis ?? null, mirrored: true };
  }
};
