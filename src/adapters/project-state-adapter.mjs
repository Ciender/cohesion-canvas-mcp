export class ProjectStateAdapter {
  constructor(session) {
    this.session = session;
  }

  async getState() {
    const page = await this.session.ensurePage();
    return page.evaluate(() => {
      const visible = (element) => {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden";
      };
      const bodyText = document.body?.innerText ?? "";
      const route = location.pathname.split("/").filter(Boolean).at(-1) ?? null;
      const treeItems = Array.from(document.querySelectorAll("[role='treeitem']"))
        .filter(visible)
        .map((element) => ({
          name: element.getAttribute("aria-label") ?? (element.innerText ?? "").trim().split("\n")[0],
          selected: element.getAttribute("aria-selected") === "true" || element.classList.contains("p-tree-node-selected"),
          expanded: element.getAttribute("aria-expanded") === "true",
        }));
      const tabs = Array.from(document.querySelectorAll("[role='tab']"))
        .filter(visible)
        .map((element) => ({
          name: (element.innerText ?? "").trim(),
          selected: element.getAttribute("aria-selected") === "true" || element.classList.contains("p-tab-active"),
        }));
      const engineMaps = {};
      for (const [name, value] of Object.entries(window.mace ?? {})) {
        if (!(value instanceof Map)) continue;
        const objects = Array.from(value.keys()).map((key) => ({
          id: typeof key === "bigint" ? String(key) : key,
          idType: typeof key,
        }));
        engineMaps[name] = {
          count: value.size,
          ids: objects.map(({ id }) => id),
          objects,
        };
      }
      return {
        source: "CANVAS renderer state",
        url: location.href,
        activity: route,
        documentTitle: document.title,
        projectLabel: bodyText.split("\n").map((line) => line.trim()).find(Boolean) ?? null,
        unsaved: /Unsaved Project|\.can\*/i.test(bodyText),
        tabs,
        visibleTree: treeItems,
        engineMaps,
      };
    });
  }
}
