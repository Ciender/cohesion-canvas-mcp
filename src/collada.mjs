import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";

const COLLADA_NS = "http://www.collada.org/2005/11/COLLADASchema";

function elementChildren(parent, localName) {
  const result = [];
  for (let child = parent?.firstChild; child; child = child.nextSibling) {
    if (child.nodeType === 1 && (!localName || child.localName === localName)) result.push(child);
  }
  return result;
}

function parseCollada(source, sourcePath) {
  const normalizedSource = source.replace(/^\uFEFF/, "");
  const document = new DOMParser().parseFromString(normalizedSource, "application/xml");
  const parserErrors = document.getElementsByTagName("parsererror");
  if (parserErrors.length > 0 || document.documentElement?.localName !== "COLLADA") {
    throw new Error(`Invalid COLLADA XML: ${sourcePath}`);
  }
  return document;
}

function visualScene(document) {
  const scenes = document.getElementsByTagNameNS(COLLADA_NS, "visual_scene");
  if (scenes.length === 0) throw new Error("COLLADA file has no visual_scene.");
  return scenes.item(0);
}

function geometryGroupNames(document) {
  return elementChildren(visualScene(document), "node")
    .filter((node) => node.getElementsByTagNameNS(COLLADA_NS, "instance_geometry").length > 0)
    .map((node) => node.getAttribute("name") || node.getAttribute("id"))
    .filter(Boolean);
}

export async function listColladaGeometryGroups(sourcePath) {
  const source = await readFile(sourcePath, "utf8");
  return [...new Set(geometryGroupNames(parseCollada(source, sourcePath)))];
}

function safeFileName(value) {
  const safe = String(value).replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").replace(/[. ]+$/g, "");
  if (!safe) throw new Error(`CAD group cannot be used as a derived filename: ${value}`);
  return safe;
}

export async function splitColladaGroups(sourcePath, groups, outputRoot) {
  const source = await readFile(sourcePath, "utf8");
  const sourceDocument = parseCollada(source, sourcePath);
  const availableGroups = [...new Set(geometryGroupNames(sourceDocument))];
  const requestedGroups = [...new Set(groups.map(String))];
  const missingGroups = requestedGroups.filter((group) => !availableGroups.includes(group));
  if (missingGroups.length > 0) {
    throw new Error(`COLLADA geometry groups were not found: ${missingGroups.join(", ")}`);
  }

  const sourceName = path.basename(sourcePath, path.extname(sourcePath));
  const outputDir = outputRoot ?? path.join(path.dirname(sourcePath), ".canvas-import", sourceName);
  await mkdir(outputDir, { recursive: true });
  const files = {};

  for (const group of requestedGroups) {
    const document = parseCollada(source, sourcePath);
    const scene = visualScene(document);
    const sceneNodes = elementChildren(scene, "node");
    const selectedNodes = sceneNodes.filter(
      (node) => (node.getAttribute("name") || node.getAttribute("id")) === group,
    );
    const geometryIds = new Set();
    for (const node of selectedNodes) {
      const instances = node.getElementsByTagNameNS(COLLADA_NS, "instance_geometry");
      for (let index = 0; index < instances.length; index += 1) {
        const reference = instances.item(index).getAttribute("url") ?? "";
        if (reference.startsWith("#")) geometryIds.add(reference.slice(1));
      }
    }
    if (geometryIds.size === 0) throw new Error(`COLLADA group has no geometry instances: ${group}`);

    for (const node of sceneNodes) {
      if (!selectedNodes.includes(node)) scene.removeChild(node);
    }
    const geometryLibraries = document.getElementsByTagNameNS(COLLADA_NS, "library_geometries");
    if (geometryLibraries.length === 0) throw new Error("COLLADA file has no library_geometries.");
    const geometryLibrary = geometryLibraries.item(0);
    for (const geometry of elementChildren(geometryLibrary, "geometry")) {
      if (!geometryIds.has(geometry.getAttribute("id"))) geometryLibrary.removeChild(geometry);
    }

    const outputPath = path.join(outputDir, `${safeFileName(group)}.dae`);
    const serialized = new XMLSerializer().serializeToString(document);
    const xml = serialized.startsWith("<?xml")
      ? serialized
      : `<?xml version="1.0" encoding="UTF-8"?>\n${serialized}`;
    await writeFile(outputPath, xml, "utf8");
    files[group] = outputPath;
  }

  return { sourcePath, outputDir, availableGroups, files };
}
