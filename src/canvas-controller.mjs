import { CanvasFileAdapter } from "./adapters/canvas-file-adapter.mjs";
import { MaceAdapter } from "./adapters/mace-adapter.mjs";
import { ProjectStateAdapter } from "./adapters/project-state-adapter.mjs";
import { RendererLogAdapter } from "./adapters/renderer-log-adapter.mjs";
import {
  CanvasController as LegacyUiController,
  createCadImportPlan,
} from "./legacy/ui-controller.mjs";
import { TOOL_REGISTRY } from "./tool-catalog.mjs";

export { createCadImportPlan };

export class CanvasController {
  constructor(options = {}) {
    this.ui = new LegacyUiController(options);
    this.mace = new MaceAdapter(this.ui);
    this.project = new ProjectStateAdapter(this.ui);
    this.files = new CanvasFileAdapter(this.ui, this.project);
    this.logs = new RendererLogAdapter(this.ui);
  }

  async invoke(toolName, args = {}) {
    const entry = TOOL_REGISTRY.get(toolName);
    if (!entry) throw new Error(`Unsupported CANVAS tool: ${toolName}`);
    return entry.handler(this, args);
  }
}
