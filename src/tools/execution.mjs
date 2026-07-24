import { toolResult, uiFallbackResult } from "../core/result.mjs";

export const legacyHandler = (tool, method, options) => async (context, args) => (
  uiFallbackResult(context, tool, args, () => context.ui[method](args), options)
);

export const directSessionHandler = (tool, method) => async (context, args) => {
  const actual = await context.ui[method](args);
  return toolResult({
    tool,
    mode: "direct",
    interfaceName: "CANVAS process/CDP session",
    requested: args,
    actual,
    verified: true,
    persisted: "not-applicable",
  });
};

export function definitions(entries) {
  return entries.map(({ handler: _handler, ...definition }) => definition);
}
