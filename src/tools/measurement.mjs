import {
  fieldsSchema,
  number,
  objectSchema,
  positionProperties,
  string,
  viewportPoint,
} from "./schema.mjs";
import { legacyHandler } from "./execution.mjs";

export const measurementTools = [
  {
    name: "canvas_add_measurement_point",
    description: "Add a CANVAS Measurement Point and return project/MACE object readback. This is a calculation probe, not the visual Microphone Production Element.",
    inputSchema: objectSchema({ name: string("Optional measurement-point name."), viewport_point: viewportPoint, ...positionProperties }),
    handler: legacyHandler("canvas_add_measurement_point", "addMeasurementPoint", {
      verify: ({ raw, readback }) => ({
        matches: raw?.visibleName === true
          || raw?.createdTreeItems?.includes(raw?.name)
          || readback?.visibleTree?.some((item) => item.name === raw?.name),
        name: raw?.name ?? null,
      }),
    }),
  },
  {
    name: "canvas_add_measurement_line",
    description: "Add a Measurement Line between two top-view points and return project-state readback.",
    inputSchema: objectSchema({
      name: string("Optional measurement-line name."),
      start: viewportPoint,
      end: viewportPoint,
      sample_density: number("Sample density."),
      fields: fieldsSchema,
    }, ["start", "end"]),
    handler: legacyHandler("canvas_add_measurement_line", "addMeasurementLine"),
  },
  {
    name: "canvas_configure_measurement",
    description: "Persistently configure a Measurement Point or Line and return project-state readback.",
    inputSchema: objectSchema({
      name: string("Measurement component name."),
      new_name: string("Optional new name."),
      ...positionProperties,
      start_x: number("Line start X."),
      start_y: number("Line start Y."),
      end_x: number("Line end X."),
      end_y: number("Line end Y."),
      normalization: string("Normalization reference."),
      sample_density: number("Sample density."),
      fields: fieldsSchema,
    }, ["name"]),
    handler: legacyHandler("canvas_configure_measurement", "configureMeasurement"),
  },
];
