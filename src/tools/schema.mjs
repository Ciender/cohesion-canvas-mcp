export const objectSchema = (properties = {}, required = []) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});

export const string = (description, values) => ({
  type: "string",
  description,
  ...(values ? { enum: values } : {}),
});

export const number = (description, minimum, maximum) => ({
  type: "number",
  description,
  ...(minimum !== undefined ? { minimum } : {}),
  ...(maximum !== undefined ? { maximum } : {}),
});

export const boolean = (description) => ({ type: "boolean", description });

export const positionProperties = {
  x: number("Global X position."),
  y: number("Global Y position."),
  z: number("Global Z position or height."),
};

export const viewportPoint = objectSchema(
  {
    x: number("Normalized horizontal viewport coordinate.", 0, 1),
    y: number("Normalized vertical viewport coordinate.", 0, 1),
  },
  ["x", "y"],
);

export const componentState = {
  visible: boolean("Desired component visibility."),
  locked: boolean("Desired component lock state."),
  spl_map: boolean("Desired SPL mapping inclusion state."),
};

export const fieldsSchema = {
  type: "object",
  description: "Visible CANVAS fields keyed by label or Angular form-control name.",
  additionalProperties: true,
};

export const engineId = {
  description: "CANVAS application ID registered in window.mace.",
  oneOf: [
    { type: "string" },
    { type: "number" },
  ],
};
