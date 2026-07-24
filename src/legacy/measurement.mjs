import { compactObject } from "./shared.mjs";

export const measurementUiMethods = {
  async addMeasurementPoint(args) {
    await this.switchActivity({ activity: "System" });
    const page = await this.ensurePage();
    const before = await page.locator("[role='treeitem']").evaluateAll(
      (items) => items.map((item) => item.getAttribute("aria-label") ?? "").filter(Boolean),
    );
    const addButton = await this.firstVisible(
      [page.locator("button:has(.icon-add-microphone):not([disabled])")],
      2500,
    );
    if (addButton) await addButton.click();
    else await this.clickByNames(["Add Measurement Point", "Measurement Point"]);

    const dialog = await this.firstVisible(
      [page.getByRole("dialog").filter({ hasText: /CREATE NEW MEASUREMENT POINT/i })],
      5000,
    );
    if (!dialog) throw new Error("CANVAS did not open the Create New Measurement Point dialog.");
    const nameInput = await this.firstVisible([dialog.locator("input[type='text']")], 1500);
    if (!nameInput) throw new Error("The Create New Measurement Point name field was not found.");
    if (args.name !== undefined) await nameInput.fill(String(args.name));
    const createdName = (await nameInput.inputValue()).trim();
    const add = await this.firstVisible(
      [dialog.getByRole("button", { name: "Add", exact: true })],
      1500,
    );
    if (!add) throw new Error("The Create New Measurement Point Add button was not found.");
    await add.click();
    await dialog.waitFor({ state: "hidden", timeout: 10_000 });

    const fields = compactObject({ Name: args.name, "Position X": args.x, "Position Y": args.y, "Position Z": args.z });
    const configuration = await this.configureFields(fields);
    const after = await page.locator("[role='treeitem']").evaluateAll(
      (items) => items.map((item) => item.getAttribute("aria-label") ?? "").filter(Boolean),
    );
    const visibleText = await page.locator("body").innerText().catch(() => "");
    return {
      kind: "measurement point",
      name: createdName,
      createdTreeItems: after.filter((name) => !before.includes(name)),
      visibleName: visibleText.split("\n").some((line) => line.trim() === createdName),
      configuration,
      viewportPointIgnored: args.viewport_point ?? null,
    };
  },

  async addMeasurementLine(args) {
    await this.switchActivity({ activity: "System" });
    await this.selectView({ view: "Top View" }).catch(() => {});
    await this.clickByNames(["Add Measurement Line", "Measurement Line"]);
    const start = await this.viewportClick(args.start);
    const end = await this.viewportClick(args.end, { clickCount: 2 });
    const fields = { Name: args.name, "Sample Density": args.sample_density, ...(args.fields ?? {}) };
    return { start, end, configuration: await this.configureFields(compactObject(fields)) };
  },

  async configureMeasurement(args) {
    await this.switchActivity({ activity: "System" });
    await this.selectComponent({ name: args.name, tab: "Measurement" });
    const fields = {
      Name: args.new_name,
      "Position X": args.x,
      "Position Y": args.y,
      "Position Z": args.z,
      "Start X": args.start_x,
      "Start Y": args.start_y,
      "End X": args.end_x,
      "End Y": args.end_y,
      "Normalize To": args.normalization,
      "Sample Density": args.sample_density,
      ...(args.fields ?? {}),
    };
    return { name: args.name, ...(await this.configureFields(compactObject(fields))) };
  }
};
