import { attrValue } from "./shared.mjs";

const DEFAULT_TIMEOUT = 15_000;

export const componentUiMethods = {
  async selectComponent({ name, tab }) {
    if (tab) await this.optionalClick([tab]);
    const page = await this.ensurePage();
    const target = await this.firstVisible(
      [
        page.getByRole("treeitem", { name, exact: true }),
        page.locator(`[aria-label="${attrValue(name)}"]`),
        page.getByText(name, { exact: true }),
      ],
      DEFAULT_TIMEOUT,
    );
    if (!target) throw new Error(`CANVAS component not found: ${name}`);
    await target.scrollIntoViewIfNeeded().catch(() => {});
    await target.click();
    return { selected: name };
  },

  async configureComponent({ name, tab, fields }) {
    if (name) await this.selectComponent({ name });
    if (tab) await this.clickByNames([tab]);
    return { component: name ?? "current selection", tab: tab ?? null, ...(await this.configureFields(fields)) };
  },

  async setToggleNearComponent(name, aliases, desired) {
    const page = await this.ensurePage();
    const componentText = await this.firstVisible([page.getByText(name, { exact: true })], 2500);
    if (!componentText) throw new Error(`Component not found: ${name}`);
    const row = componentText.locator("xpath=ancestor::*[@role='treeitem' or self::li or contains(@class,'node') or contains(@class,'row')][1]");
    for (const alias of aliases) {
      const button = await this.firstVisible(
        [
          row.getByRole("button", { name: alias, exact: false }),
          row.locator(`[aria-label*="${attrValue(alias)}" i]`),
          row.locator(`[title*="${attrValue(alias)}" i]`),
        ],
        800,
      );
      if (!button) continue;
      const pressed = await button.getAttribute("aria-pressed");
      const checked = await button.getAttribute("aria-checked");
      const current = pressed !== null ? pressed === "true" : checked !== null ? checked === "true" : null;
      if (current === null || current !== desired) await button.click();
      return { desired, changed: current === null || current !== desired, previous: current };
    }
    throw new Error(`Toggle not found for '${name}': ${aliases.join(" | ")}`);
  },

  async setComponentState({ name, visible, locked, spl_map }) {
    await this.selectComponent({ name });
    const result = { name };
    if (visible !== undefined) result.visible = await this.setToggleNearComponent(name, ["Visibility", "Visible", "Show", "Hide"], visible);
    if (locked !== undefined) result.locked = await this.setToggleNearComponent(name, ["Lock", "Locked", "Unlock"], locked);
    if (spl_map !== undefined) result.splMap = await this.setToggleNearComponent(name, ["SPL Map", "Mapping", "Map"], spl_map);
    return result;
  },

  async deleteComponent({ name, confirm }) {
    if (confirm !== true) throw new Error("Deletion refused: confirm must be true.");
    await this.selectComponent({ name });
    try {
      await this.clickByNames(["Delete", "Remove"]);
    } catch {
      const page = await this.ensurePage();
      const candidates = page.locator("button:has(.icon-trash)");
      let deleteButton = null;
      for (let index = 0; index < await candidates.count(); index += 1) {
        const candidate = candidates.nth(index);
        if (await candidate.isVisible() && await candidate.isEnabled()) {
          deleteButton = candidate;
          break;
        }
      }
      if (!deleteButton) throw new Error(`Delete control was not enabled for '${name}'.`);
      await deleteButton.click();
    }
    await this.optionalClick(["Delete", "Yes", "Confirm"]);
    return { deleted: name };
  }
};
