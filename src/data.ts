/** Loads the bundled catalogue. Templates go through the same checks as imported files. */
import movements from "../catalog/movements.json";
import parts from "../catalog/parts.json";
import rules from "../catalog/rules.json";
import straps from "../catalog/straps.json";
import sbgw231 from "../catalog/templates/sbgw231.json";
import skx007 from "../catalog/templates/skx007.json";
import srpg31 from "../catalog/templates/srpg31.json";
import { createCatalog, type CatalogData } from "./model/catalog";
import { parseBuild } from "./model/serialise";
import type { Template } from "./model/types";

export const catalog = createCatalog({ parts, movements, straps, rules } as unknown as CatalogData);

export const templates: Template[] = (([skx007, sbgw231, srpg31] as unknown) as Template[]).map((template) => {
  const parsed = parseBuild(template.build, catalog);
  if (!parsed.ok) throw new Error(`Template ${template.id}: ${parsed.error.code} at ${parsed.error.path}`);
  return { ...template, build: parsed.build };
});
