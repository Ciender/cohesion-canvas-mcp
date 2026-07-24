import { automationUiMethods } from "./automation.mjs";
import { cadUiMethods } from "./cad.mjs";
import { componentUiMethods } from "./component.mjs";
import { measurementUiMethods } from "./measurement.mjs";
import { navigationUiMethods } from "./navigation.mjs";
import { projectUiMethods } from "./project.mjs";
import { CanvasUiSession } from "./session.mjs";
import { simulationUiMethods } from "./simulation.mjs";
import { systemUiMethods } from "./system.mjs";
import { venueUiMethods } from "./venue.mjs";

export { createCadImportPlan } from "./cad.mjs";

export class CanvasController extends CanvasUiSession {}

Object.assign(
  CanvasController.prototype,
  projectUiMethods,
  navigationUiMethods,
  componentUiMethods,
  venueUiMethods,
  systemUiMethods,
  measurementUiMethods,
  simulationUiMethods,
  cadUiMethods,
  automationUiMethods,
);
