import { uiFallbackResult } from "../core/result.mjs";
import { boolean, number, objectSchema, string } from "./schema.mjs";
import { legacyHandler } from "./execution.mjs";

export const fallbackTools = [
  {
    name: "canvas_click",
    description: "Low-level semantic UI fallback. Use only when no typed direct or project tool exists.",
    inputSchema: objectSchema({
      name: string("Visible or accessible target name."),
      exact: boolean("Require exact text."),
      timeout_ms: number("Timeout in milliseconds.", 100, 60000),
    }, ["name"]),
    handler: async (context, args) => uiFallbackResult(
      context,
      "canvas_click",
      args,
      () => context.ui.clickByNames([args.name], args),
      { persisted: "unknown" },
    ),
  },
  {
    name: "canvas_set_field",
    description: "Low-level Angular field fallback. Use only when no typed tool exists.",
    inputSchema: objectSchema({
      label: string("Visible field label."),
      control: string("Angular formControlName."),
      value: { description: "Text, number, or boolean value." },
      type: string("Field behavior.", ["auto", "text", "number", "checkbox"]),
    }, ["value"]),
    handler: legacyHandler("canvas_set_field", "setField"),
  },
  {
    name: "canvas_select_option",
    description: "Low-level PrimeNG/native dropdown fallback. Use only when no typed tool exists.",
    inputSchema: objectSchema({
      label: string("Visible dropdown label."),
      control: string("Angular formControlName."),
      option: string("Visible option text."),
      exact: boolean("Require exact option text."),
    }, ["option"]),
    handler: legacyHandler("canvas_select_option", "selectOption"),
  },
  {
    name: "canvas_press_key",
    description: "Low-level keyboard fallback. Use only when a CANVAS command has no direct or typed tool.",
    inputSchema: objectSchema({ key: string("Playwright key or chord."), delay_ms: number("Delay between key events.", 0, 1000) }, ["key"]),
    handler: async (context, args) => uiFallbackResult(
      context,
      "canvas_press_key",
      args,
      async () => {
        await (await context.ui.ensurePage()).keyboard.press(args.key, { delay: args.delay_ms ?? 0 });
        return { pressed: args.key };
      },
      { persisted: "unknown" },
    ),
  },
  {
    name: "canvas_run_steps",
    description: "Run a bounded sequence of explicitly requested semantic UI fallback steps.",
    inputSchema: objectSchema({
      steps: {
        type: "array",
        minItems: 1,
        maxItems: 100,
        items: {
          type: "object",
          required: ["action"],
          properties: {
            action: { type: "string", enum: ["click", "fill", "select", "press", "wait", "activity", "component", "viewport_click"] },
            name: { type: "string" },
            label: { type: "string" },
            control: { type: "string" },
            value: {},
            option: { type: "string" },
            key: { type: "string" },
            ms: { type: "number" },
            x: { type: "number" },
            y: { type: "number" },
          },
          additionalProperties: false,
        },
      },
    }, ["steps"]),
    handler: legacyHandler("canvas_run_steps", "runSteps"),
  },
];
