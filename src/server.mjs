#!/usr/bin/env node

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { CanvasController } from "./canvas-controller.mjs";
import { TOOL_CATALOG, TOOL_NAMES } from "./tool-catalog.mjs";

const controller = new CanvasController();
const server = new Server(
  { name: "canvas-mcp", version: "0.2.0" },
  { capabilities: { tools: {} } },
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOL_CATALOG }));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const name = request.params.name;
  if (!TOOL_NAMES.has(name)) {
    return {
      isError: true,
      content: [{ type: "text", text: `Unknown CANVAS MCP tool: ${name}` }],
    };
  }

  try {
    const result = await controller.invoke(name, request.params.arguments ?? {});
    const image = result?.mimeType === "image/png"
      ? result
      : result?.actual?.mimeType === "image/png"
        ? result.actual
        : null;
    if (image?.data) {
      const textResult = image === result
        ? { path: image.path, mimeType: image.mimeType }
        : { ...result, actual: { path: image.path, mimeType: image.mimeType, captureMode: image.captureMode } };
      return {
        content: [
          { type: "text", text: JSON.stringify(textResult, null, 2) },
          { type: "image", data: image.data, mimeType: image.mimeType },
        ],
      };
    }
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(result, (_, value) => (typeof value === "bigint" ? value.toString() : value), 2),
        },
      ],
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`[canvas-mcp] ${name} failed: ${message}\n`);
    return {
      isError: true,
      content: [{ type: "text", text: JSON.stringify({ error: message, tool: name }, null, 2) }],
    };
  }
});

const transport = new StdioServerTransport();
await server.connect(transport);
process.stderr.write(`[canvas-mcp] ready with ${TOOL_CATALOG.length} tools\n`);
