import { compactObject } from "./shared.mjs";

export const venueUiMethods = {
  async addAudienceArea({ name, points, fields = {} }) {
    await this.switchActivity({ activity: "Venue" });
    await this.selectView({ view: "Top View" }).catch(() => {});
    await this.clickByNames(["Add Audience Area", "Add Area", "Add Zone"]);
    const clicks = [];
    for (const point of points) clicks.push(await this.viewportClick(point));
    await (await this.ensurePage()).keyboard.press("Enter").catch(() => {});
    if (name) fields = { Name: name, ...fields };
    return { clicks, configuration: await this.configureFields(fields) };
  },

  async addSection({ area, name, audience_height, height, fields = {} }) {
    await this.switchActivity({ activity: "Venue" });
    await this.selectComponent({ name: area });
    await this.clickByNames(["Add Section", "New Section"]);
    if (name) fields = { Name: name, ...fields };
    if (audience_height) fields["Audience Height"] = { type: "select", value: audience_height };
    if (height !== undefined) fields.Height = height;
    return { area, configuration: await this.configureFields(fields) };
  },

  async addProductionElement(args) {
    await this.switchActivity({ activity: "Venue" });
    await this.clickByNames(["Add Production Element", "Production Element"]);
    await this.clickByNames([args.preset]);
    let placement = null;
    if (args.viewport_point) placement = await this.viewportClick(args.viewport_point);
    const fields = compactObject({
      Name: args.name,
      "Position X": args.x,
      "Position Y": args.y,
      "Position Z": args.z,
      Rotation: args.rotation,
      Width: args.width,
      Depth: args.depth,
      Height: args.height,
    });
    return { preset: args.preset, placement, configuration: await this.configureFields(fields) };
  }
};
