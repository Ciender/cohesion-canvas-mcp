import { sleep } from "./shared.mjs";

function frequencyOption(value) {
  if (typeof value !== "number") return String(value);
  if (value >= 1000) return `${Number((value / 1000).toFixed(3))} kHz`;
  return `${Number(value.toFixed(3))} Hz`;
}

function simulationOption(control, value) {
  if (control === "inputSpectrum" && /^IEC\s*268$/i.test(String(value))) return "Program (IEC 268)";
  if (control === "frequency") return frequencyOption(value);
  if (control === "weighting" && /^[ACZ]$/i.test(String(value))) return `dB-${String(value).toUpperCase()}`;
  if (control === "stepValue" && typeof value === "number") return `${value} dB`;
  return String(value);
}

export const simulationUiMethods = {
  async openSimulationSettings() {
    const page = await this.ensurePage();
    const quickSettings = await this.firstVisible(
      [page.locator("button.toggle-dialog-button:not([disabled])")],
      1200,
    );
    if (quickSettings) {
      await quickSettings.click();
      return { clicked: "Quick Simulation Settings", selector: "button.toggle-dialog-button" };
    }
    return this.clickByNames(["Simulation Settings", "Quick Simulation Settings", "Simulation"]);
  },

  async applySetting(kind, labels, value, control) {
    if (value === undefined) return null;
    if (kind === "select") {
      return this.selectOption({
        control,
        label: labels[0],
        option: simulationOption(control, value),
        exact: false,
      });
    }
    if (kind === "checkbox") return this.setField({ control, label: labels[0], value: Boolean(value), type: "checkbox" });
    return this.setField({ control, label: labels[0], value, type: kind });
  },

  async syncSimulationParametersUi(args) {
    const definitions = [
      ["select", ["Input Spectrum", "Spectrum"], args.input_spectrum, "inputSpectrum"],
      ["select", ["Bandwidth"], args.bandwidth, "bandwidth"],
      ["select", ["Frequency", "Center Frequency"], args.frequency_hz, "frequency"],
      ["select", ["Weighting"], args.weighting, "weighting"],
      ["number", ["Temperature"], args.temperature_c, "temperature"],
      ["number", ["%HR", "Humidity", "Relative Humidity"], args.humidity_percent, "humidity"],
      ["number", ["Drive Level"], args.drive_level_dbu, "driveLevel"],
    ];
    await this.switchActivity({ activity: "System" });
    await this.openSimulationSettings();
    const applied = [];
    const failed = [];
    for (const [kind, labels, value, control] of definitions) {
      if (value === undefined) continue;
      try {
        applied.push(await this.applySetting(kind, labels, value, control));
      } catch (error) {
        failed.push({ control, labels, error: String(error?.message ?? error) });
      }
    }
    const page = await this.ensurePage();
    const dialog = await this.firstVisible(
      [page.getByRole("dialog").filter({ hasText: /Calculation Parameters[\s\S]*Mapping/i })],
      1200,
    );
    if (dialog) {
      const apply = dialog.getByRole("button", { name: "Apply", exact: true });
      if (await apply.isEnabled().catch(() => false)) await apply.click();
      const ok = dialog.getByRole("button", { name: "Ok", exact: true });
      if (await ok.isEnabled().catch(() => false)) await ok.click();
      await dialog.waitFor({ state: "hidden", timeout: 5000 }).catch(() => {});
    }
    return { applied, failed, uiSynchronized: failed.length === 0 };
  },

  async setMappingSettings(args) {
    await this.switchActivity({ activity: "System" });
    await this.openSimulationSettings();
    await this.optionalClick(["Mapping", "Mapping Settings"]);
    const definitions = [
      ["checkbox", ["Auto Recalculate", "Auto"], args.auto_recalculate, "autoRecalculate"],
      ["checkbox", ["IsoContour", "Iso Contour"], args.iso_contour, "stepActive"],
      ["select", ["Resolution"], args.resolution, "resolution"],
      ["select", ["Colormap", "Color Map"], args.colormap, "colormap"],
      ["select", ["dB/Div", "dB per Division"], args.db_per_division, "stepValue"],
      ["number", ["Scale Minimum", "Minimum"], args.scale_min_db, null],
      ["number", ["Scale Maximum", "Maximum"], args.scale_max_db, null],
    ];
    const applied = [];
    const failed = [];
    for (const [kind, labels, value, control] of definitions) {
      if (value === undefined) continue;
      try {
        applied.push(await this.applySetting(kind, labels, value, control));
      } catch (error) {
        failed.push({ control, labels, error: String(error?.message ?? error) });
      }
    }
    const page = await this.ensurePage();
    const dialog = await this.firstVisible(
      [page.getByRole("dialog").filter({ hasText: /Calculation Parameters[\s\S]*Mapping/i })],
      1200,
    );
    if (dialog) {
      const apply = dialog.getByRole("button", { name: "Apply", exact: true });
      if (await apply.isEnabled().catch(() => false)) await apply.click();
      const ok = dialog.getByRole("button", { name: "Ok", exact: true });
      if (await ok.isEnabled().catch(() => false)) await ok.click();
      await dialog.waitFor({ state: "hidden", timeout: 5000 }).catch(() => {});
    }
    return { applied, failed };
  },

  async calculateMap({ timeout_ms = 120_000 } = {}) {
    await this.switchActivity({ activity: "System" });
    const page = await this.ensurePage();
    const dispatched = await page.evaluate(async () => {
      const send = (key, code) => !document.dispatchEvent(new KeyboardEvent("keydown", {
        key,
        code,
        bubbles: true,
        cancelable: true,
      }));
      const fullMapAccepted = send("f", "KeyF");
      await new Promise((resolve) => setTimeout(resolve, 50));
      const recalculateAccepted = send("v", "KeyV");
      return {
        commands: ["FullMapping", "RecalculateMap"],
        shortcuts: ["F", "V"],
        fullMapAccepted,
        recalculateAccepted,
      };
    });
    if (!dispatched.recalculateAccepted) {
      throw new Error("CANVAS did not accept its built-in RecalculateMap shortcut command.");
    }
    const deadline = Date.now() + timeout_ms;
    let observedBusy = false;
    const started = Date.now();
    while (Date.now() < deadline) {
      const body = await page.locator("body").innerText().catch(() => "");
      const calculationUi = await page.evaluate(() => ({
        spinner: Array.from(document.querySelectorAll('[data-testid="splmap-calc-spinner"]'))
          .some((element) => element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })),
        stopping: Array.from(document.querySelectorAll(".manual-calc-button.icon-stop-circle"))
          .some((element) => element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })),
      }));
      const busy = calculationUi.spinner
        || calculationUi.stopping
        || /calculating|recalculating|processing|cancel calculation/i.test(body);
      observedBusy ||= busy;
      if (observedBusy && !busy) {
        return { dispatched, completed: true, observedBusy, elapsedMs: Date.now() - started };
      }
      if (!observedBusy && Date.now() + 1500 > deadline) break;
      await sleep(500);
      if (!observedBusy && Date.now() - started > 2500) {
        return { dispatched, completed: true, observedBusy: false, elapsedMs: Date.now() - started };
      }
    }
    throw new Error(`SPL map calculation did not settle within ${timeout_ms} ms.`);
  },

  async setMapDisplay({ map_type, visible }) {
    await this.switchActivity({ activity: "System" });
    const result = {};
    if (map_type) result.mapType = await this.clickByNames(map_type === "Dot" ? ["Dot Mapping", "Dot Map", "Dot"] : ["Full Mapping", "Full Map", "Full"]);
    if (visible !== undefined) {
      const page = await this.ensurePage();
      const button = await this.firstVisible(
        [
          page.getByRole("button", { name: /SPL Map/i }),
          page.locator("[aria-label*='SPL Map' i]"),
          page.locator("[title*='SPL Map' i]"),
          page.locator("p-togglebutton:has(.icon-simulation-visible-big)"),
          page.locator("p-togglebutton:has(.icon-simulation-hidden-big)"),
        ],
        2500,
      );
      if (!button) throw new Error("SPL Map visibility control was not found.");
      const pressed = await button.getAttribute("aria-pressed");
      const current = pressed === null ? null : pressed === "true";
      if (current === null || current !== visible) await button.click();
      result.visible = { desired: visible, previous: current };
    }
    return result;
  }
};
