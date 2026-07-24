import { sleep } from "./shared.mjs";

export const navigationUiMethods = {
  async switchActivity({ activity }) {
    const page = await this.ensurePage();
    const routeName = activity.toUpperCase();
    if (page.url().toUpperCase().endsWith(`/${routeName}`)) {
      return { activity, clicked: null, alreadyActive: true, url: page.url() };
    }

    const iconClass = activity === "Venue" ? "icon-venue" : "icon-system";
    const iconButton = await this.firstVisible(
      [page.locator(`button:has(.${iconClass})`)],
      900,
    );
    const names = activity === "Venue"
      ? ["Venue Activity", "Venue"]
      : ["System Activity", "System"];
    const clicked = iconButton
      ? await iconButton.click().then(() => ({ clicked: activity, selector: `.${iconClass}` }))
      : await this.clickByNames(names);
    await page.waitForURL((url) => url.href.toUpperCase().endsWith(`/${routeName}`), { timeout: 5000 });
    return { activity, clicked, alreadyActive: false, url: page.url() };
  },

  async selectView({ view, pane = 1 }) {
    const page = await this.ensurePage();
    const paneRoots = page.locator("app-workspace-panel,[data-pane],.view-pane,.workspace-pane");
    const root = (await paneRoots.count()) >= pane ? paneRoots.nth(pane - 1) : page.locator("body");
    const dropdown = await this.firstVisible(
      [
        root.getByRole("combobox", { name: /view/i }),
        root.locator("[aria-label*='View' i]"),
        root.locator(".view-select,.view-selector"),
      ],
      1800,
    );
    if (dropdown) {
      await dropdown.click();
      const option = await this.firstVisible(
        [
          page.locator(".p-select-option").filter({ hasText: view }),
          page.getByRole("option", { name: view, exact: true }),
          page.getByText(view, { exact: true }),
        ],
        1800,
      );
      if (!option) throw new Error(`CANVAS view option was not found: ${view}`);
      await option.click();
    } else {
      await this.clickByNames(["View Selection", "Select View", "View"]);
      await this.clickByNames([view]);
    }
    await sleep(300);
    return { view, pane };
  },

  async largestCanvas() {
    const page = await this.ensurePage();
    const canvases = page.locator("canvas:visible");
    const count = await canvases.count();
    let best = null;
    for (let index = 0; index < count; index += 1) {
      const locator = canvases.nth(index);
      const box = await locator.boundingBox();
      if (!box) continue;
      if (!best || box.width * box.height > best.box.width * best.box.height) best = { locator, box, index };
    }
    if (!best) throw new Error("No visible CANVAS model viewport canvas was found.");
    return best;
  },

  async viewportClick(point, options = {}) {
    const page = await this.ensurePage();
    const { box, index } = await this.largestCanvas();
    const x = box.x + box.width * point.x;
    const y = box.y + box.height * point.y;
    await page.mouse.click(x, y, { clickCount: options.clickCount ?? 1 });
    return { canvasIndex: index, normalized: point, pixel: { x, y }, viewport: box };
  }
};
