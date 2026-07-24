import { toolResult, uiFallbackResult } from "../core/result.mjs";
import {
  boolean,
  engineId,
  fieldsSchema,
  number,
  objectSchema,
  positionProperties,
  string,
} from "./schema.mjs";
import { legacyHandler } from "./execution.mjs";

export const systemTools = [
  {
    name: "canvas_list_engine_objects",
    description: "List application IDs currently registered in window.mace maps for clusters, surfaces, measurements, and related engine objects.",
    inputSchema: objectSchema(),
    handler: async (context) => {
      const actual = await context.mace.listObjects();
      return toolResult({
        tool: "canvas_list_engine_objects",
        mode: "direct",
        interfaceName: "window.mace object maps",
        actual,
        verified: actual.available,
        persisted: "read-only",
      });
    },
  },
  {
    name: "canvas_get_source_engine_state",
    description: "Read a sound source directly from MACE using its CANVAS application ID.",
    inputSchema: objectSchema({ id: engineId }, ["id"]),
    handler: async (context, args) => {
      const actual = await context.mace.getSourceState(args.id);
      return toolResult({
        tool: "canvas_get_source_engine_state",
        mode: "direct",
        interfaceName: "window.mace.getCluster",
        requested: args,
        actual,
        verified: actual !== null && actual !== undefined,
        persisted: "read-only",
      });
    },
  },
  {
    name: "canvas_set_source_engine_parameters",
    description: "Directly set an existing MACE source position, orientation, gain, delay, or mute by application ID, then return getCluster readback. Engine-session only.",
    inputSchema: objectSchema({
      id: engineId,
      ...positionProperties,
      roll: number("Roll in degrees."),
      pitch: number("Pitch in degrees."),
      yaw: number("Yaw/azimuth in degrees."),
      gain_db: number("Gain in dB."),
      delay_ms: number("Delay in milliseconds."),
      mute: boolean("Mute state."),
    }, ["id"]),
    handler: (context, args) => context.mace.setSourceParameters(args),
  },
  {
    name: "canvas_get_surface_engine_state",
    description: "Read an imported acoustic Surface directly from MACE using its CANVAS application ID.",
    inputSchema: objectSchema({ id: engineId }, ["id"]),
    handler: async (context, args) => {
      const actual = await context.mace.getSurfaceState(args.id);
      return toolResult({
        tool: "canvas_get_surface_engine_state",
        mode: "direct",
        interfaceName: "window.mace.getSurface",
        requested: args,
        actual,
        verified: actual !== null && actual !== undefined,
        persisted: "read-only",
      });
    },
  },
  {
    name: "canvas_set_surface_engine_transform",
    description: "Directly move or rotate an acoustic Surface by application ID, then return getSurface readback. Engine-session only.",
    inputSchema: objectSchema({
      id: engineId,
      ...positionProperties,
      roll: number("Roll in degrees."),
      pitch: number("Pitch in degrees."),
      yaw: number("Yaw in degrees."),
    }, ["id"]),
    handler: (context, args) => context.mace.setSurfaceTransform(args),
  },
  {
    name: "canvas_add_source_group",
    description: "Create a CANVAS source group and read back project state.",
    inputSchema: objectSchema({ name: string("Source group name."), members: { type: "array", items: { type: "string" } } }, ["name"]),
    handler: legacyHandler("canvas_add_source_group", "addSourceGroup"),
  },
  {
    name: "canvas_list_speaker_models",
    description: "List locally installed Cohesion speaker configuration and response files.",
    inputSchema: objectSchema({ filter: string("Optional case-insensitive model-name filter.") }),
    handler: async (context, args) => toolResult({
      tool: "canvas_list_speaker_models",
      mode: "direct-filesystem",
      interfaceName: "CANVAS local speaker assets",
      requested: args,
      actual: await context.ui.listSpeakerModels(args),
      verified: true,
      persisted: "read-only",
    }),
  },
  {
    name: "canvas_add_sound_source",
    description: "Create a Cohesion source/cluster through CANVAS project state, then return renderer/MACE readback.",
    inputSchema: objectSchema({
      name: string("Source name."),
      cluster_type: string("Cluster/source type shown by CANVAS."),
      predefined_cluster: string("Optional predefined cluster name."),
      family: string("Loudspeaker family."),
      arrangement: string("Arrangement option."),
      assembly: string("Assembly option."),
      sub_preset: string("Subwoofer preset."),
      array_stacks: number("Number of array stacks.", 1),
      cabinet_quantity: number("Number of cabinets.", 1),
      create_group: boolean("Create a source group."),
      create_pair: boolean("Create a mirrored pair."),
      ...positionProperties,
      rotation: number("Horizontal rotation/azimuth."),
      spacing: number("Source spacing."),
      length: number("Array length."),
      angle_across: number("Angle across."),
      angle_radius: number("Angle radius."),
    }),
    handler: (context, args) => uiFallbackResult(
      context,
      "canvas_add_sound_source",
      args,
      async () => {
        const before = await context.mace.listObjects();
        const ui = await context.ui.addSoundSource(args);
        const after = await context.mace.listObjects();
        const beforeIds = before.maps?.clusters?.map((item) => item.id) ?? [];
        const afterIds = after.maps?.clusters?.map((item) => item.id) ?? [];
        const createdIds = afterIds.filter((id) => !beforeIds.includes(id));
        const pairMatches = args.create_pair === undefined
          || (args.create_pair ? createdIds.length >= 2 : createdIds.length === 1);
        return { ...ui, createdIds, pairMatches, engineObjects: { before, after } };
      },
      { verify: ({ requested, raw }) => ({
        matches: Array.isArray(raw?.createdIds)
          && raw.createdIds.length > 0
          && raw.pairMatches === true
          && requested.create_group !== true,
        createdIds: raw?.createdIds ?? [],
        pairMatches: raw?.pairMatches ?? null,
        unsupported: raw?.unsupported ?? [],
      }) },
    ),
  },
  {
    name: "canvas_configure_sound_source",
    description: "Persistently configure a source through CANVAS project state. For engine-only direct changes, use canvas_set_source_engine_parameters.",
    inputSchema: objectSchema({
      name: string("Existing source name."),
      new_name: string("Optional new name."),
      ...positionProperties,
      rotation: number("Rotation/azimuth."),
      pitch: number("Pitch."),
      roll: number("Roll."),
      mounting: string("Mounting option."),
      fields: fieldsSchema,
    }, ["name"]),
    handler: legacyHandler("canvas_configure_sound_source", "configureSoundSource"),
  },
  {
    name: "canvas_set_source_processing",
    description: "Persistently set source gain, delay, mute, or polarity through CANVAS project state.",
    inputSchema: objectSchema({
      name: string("Source name."),
      gain_db: number("Gain in dB."),
      delay_ms: number("Delay in milliseconds."),
      mute: boolean("Mute state."),
      polarity: string("Polarity option."),
      fields: fieldsSchema,
    }, ["name"]),
    handler: legacyHandler("canvas_set_source_processing", "setSourceProcessing"),
  },
  {
    name: "canvas_set_enclosure_angles",
    description: "Persistently set line-array enclosure angles and return project-state readback.",
    inputSchema: objectSchema({ name: string("Line-array source name."), angles: { type: "array", minItems: 1, items: { type: "number" } } }, ["name", "angles"]),
    handler: legacyHandler("canvas_set_enclosure_angles", "setEnclosureAngles"),
  },
  {
    name: "canvas_mirror_source",
    description: "Mirror a source through CANVAS project state and return readback.",
    inputSchema: objectSchema({ name: string("Source name."), axis: string("Mirror axis.", ["X", "Y"]) }, ["name"]),
    handler: legacyHandler("canvas_mirror_source", "mirrorSource"),
  },
];
