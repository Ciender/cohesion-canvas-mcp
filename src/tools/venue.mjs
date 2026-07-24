import {
  boolean,
  componentState,
  fieldsSchema,
  number,
  objectSchema,
  positionProperties,
  string,
  viewportPoint,
} from "./schema.mjs";
import { legacyHandler } from "./execution.mjs";

export const venueTools = [
  {
    name: "canvas_switch_activity",
    description: "Switch between Venue and System. This is navigation only and is verified from the CANVAS route.",
    inputSchema: objectSchema({ activity: string("Target design activity.", ["Venue", "System"]) }, ["activity"]),
    handler: legacyHandler("canvas_switch_activity", "switchActivity"),
  },
  {
    name: "canvas_select_component",
    description: "Select a named CANVAS component and return the visible project-state readback.",
    inputSchema: objectSchema({ name: string("Exact component name."), tab: string("Optional component tab.") }, ["name"]),
    handler: legacyHandler("canvas_select_component", "selectComponent", { persisted: "not-applicable" }),
  },
  {
    name: "canvas_configure_component",
    description: "Compatibility tool for component fields that do not yet have a typed direct tool. Returns project-state readback.",
    inputSchema: objectSchema({ name: string("Optional component name."), tab: string("Optional component tab."), fields: fieldsSchema }, ["fields"]),
    handler: legacyHandler("canvas_configure_component", "configureComponent"),
  },
  {
    name: "canvas_set_component_state",
    description: "Set visibility, lock state, and SPL-map inclusion for a named component and read back the project tree.",
    inputSchema: objectSchema({ name: string("Component name."), ...componentState }, ["name"]),
    handler: legacyHandler("canvas_set_component_state", "setComponentState"),
  },
  {
    name: "canvas_delete_component",
    description: "Delete a component after explicit confirmation and read back the project tree.",
    inputSchema: objectSchema({ name: string("Component name."), confirm: boolean("Must be true to delete.") }, ["name", "confirm"]),
    handler: legacyHandler("canvas_delete_component", "deleteComponent"),
  },
  {
    name: "canvas_add_audience_area",
    description: "Draw an audience area from top-view points. Geometry drawing is an explicit viewport UI fallback.",
    inputSchema: objectSchema({
      name: string("Optional area name."),
      points: { type: "array", minItems: 3, items: viewportPoint },
      fields: fieldsSchema,
    }, ["points"]),
    handler: legacyHandler("canvas_add_audience_area", "addAudienceArea"),
  },
  {
    name: "canvas_add_section",
    description: "Add a seating section to an audience area and return project-state readback.",
    inputSchema: objectSchema({
      area: string("Parent audience area name."),
      name: string("Optional section name."),
      audience_height: string("Seated, Standing, or Custom."),
      height: number("Custom audience height."),
      fields: fieldsSchema,
    }, ["area"]),
    handler: legacyHandler("canvas_add_section", "addSection"),
  },
  {
    name: "canvas_add_production_element",
    description: "Add a visual-only Stage, Jumbotron, or Microphone Production Element and read back project state.",
    inputSchema: objectSchema({
      preset: string("Production element preset.", ["Stage", "Jumbotron", "Microphone"]),
      name: string("Optional component name."),
      viewport_point: viewportPoint,
      ...positionProperties,
      rotation: number("Rotation in degrees."),
      width: number("Element width."),
      depth: number("Element depth."),
      height: number("Element height."),
    }, ["preset"]),
    handler: legacyHandler("canvas_add_production_element", "addProductionElement"),
  },
];
