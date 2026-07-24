function compact(value) {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined));
}

export function toolResult({
  tool,
  mode,
  interfaceName,
  requested,
  actual,
  verified,
  persisted,
  warnings,
  diagnostics,
}) {
  return compact({
    tool,
    execution: compact({
      mode,
      interface: interfaceName,
      verified: verified ?? false,
      persisted: persisted ?? "unknown",
    }),
    requested,
    actual,
    warnings: warnings?.length ? warnings : undefined,
    diagnostics,
  });
}

export async function uiFallbackResult(context, tool, requested, operation, options = {}) {
  const raw = await operation();
  let readback;
  let readbackError;
  if (options.readback !== false) {
    try {
      readback = await context.project.getState();
    } catch (error) {
      readbackError = String(error?.message ?? error);
    }
  }
  let verification = {
    available: false,
    matches: false,
    reason: "CANVAS exposes no getter for this project mutation.",
  };
  if (options.verify) {
    const result = await options.verify({ requested, raw, readback });
    verification = typeof result === "boolean"
      ? { available: true, matches: result }
      : { available: true, ...result };
  }
  const verified = verification.matches === true && !readbackError;
  return toolResult({
    tool,
    mode: "ui-fallback",
    interfaceName: options.interfaceName ?? "CANVAS semantic UI",
    requested,
    actual: compact({ raw, readback, verification }),
    verified,
    persisted: options.persisted ?? (verified ? "project-state" : "unknown"),
    warnings: [
      "CANVAS exposes no supported project-edit API for this operation; the semantic UI compatibility layer was used.",
      ...(!verified ? ["Project-state readback is diagnostic only; no program getter proved that the requested mutation was applied."] : []),
      ...(readbackError ? [`Project-state readback failed: ${readbackError}`] : []),
    ],
  });
}
