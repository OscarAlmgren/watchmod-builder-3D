/**
 * Build <-> JSON. Imported files are untrusted, so every field is checked.
 * Rule violations other than duplicates are kept: they are shown inline.
 */
import { slotForCategory, type Catalog } from "./catalog";
import { isHexColour, validateCustomisation } from "./customisation";
import { validateSequence } from "./rules";
import { LUMINOUS_COLOURS, type Build } from "./types";

export type ParseErrorCode = "invalidJson" | "wrongSchema" | "unsupportedVersion" | "invalidShape";
export type ParseResult =
  | { ok: true; build: Build }
  | { ok: false; error: { code: ParseErrorCode; path: string } };

export const toJSON = (build: Build): string => JSON.stringify(build, null, 2);

class Invalid extends Error {}
type Check = (value: unknown, path: string) => void;

const fail = (path: string): never => {
  throw new Invalid(path);
};
const str: Check = (v, p) => void (typeof v === "string" || fail(p));
const num: Check = (v, p) => void (Number.isFinite(v) || fail(p));
const bool: Check = (v, p) => void (typeof v === "boolean" || fail(p));
const hex: Check = (v, p) => void ((typeof v === "string" && isHexColour(v)) || fail(p));
const oneOf =
  (...values: unknown[]): Check =>
  (v, p) =>
    void (values.includes(v) || fail(p));
const nullable =
  (check: Check): Check =>
  (v, p) => {
    if (v !== null) check(v, p);
  };
const optional =
  (check: Check): Check =>
  (v, p) => {
    if (v !== undefined) check(v, p);
  };
const list =
  (check: Check): Check =>
  (v, p) =>
    Array.isArray(v) ? v.forEach((item, i) => check(item, `${p}[${i}]`)) : fail(p);
const object =
  (shape: Record<string, Check>): Check =>
  (v, p) => {
    if (typeof v !== "object" || v === null || Array.isArray(v)) fail(p);
    for (const [key, check] of Object.entries(shape)) {
      check((v as Record<string, unknown>)[key], `${p}.${key}`);
    }
  };
const variant =
  (tag: string, variants: Record<string, Record<string, Check>>): Check =>
  (v, p) => {
    const name = (v as Record<string, unknown> | null)?.[tag];
    if (typeof name !== "string" || !Object.hasOwn(variants, name)) fail(`${p}.${tag}`);
    object(variants[name as string]!)(v, p);
  };

const stops = list(object({ offset: num, colour: str }));
const centre = object({ x: num, y: num });
const fill = variant("type", {
  solid: { colour: str },
  linear: { stops, angleDeg: num },
  radial: { stops, centre, radius: num },
  sunburst: { stops, centre, rays: num },
  concentric: { stops, centre, rings: num },
  conic: { stops, centre, startAngleDeg: num },
});
const shape = oneOf("applied", "baton", "arabic");
const position = variant("kind", { clock: { hour: num }, angle: { deg: num } });

const customisation = object({
  luminous: oneOf(...Object.keys(LUMINOUS_COLOURS)),
  dial: object({ fill, texture: oneOf("smooth", "grain") }),
  indices: object({
    defaults: object({ shape, colour: str, heightMm: num, lume: bool }),
    items: list(
      object({
        id: str,
        position,
        shape: optional(shape),
        colour: optional(str),
        heightMm: optional(num),
        lume: optional(bool),
      }),
    ),
  }),
  texts: list(
    object({
      id: str,
      content: str,
      fontFamily: str,
      sizeMm: num,
      colour: str,
      xMm: num,
      yMm: num,
      rotationDeg: num,
    }),
  ),
});

const entry = object({
  uid: str,
  partId: str,
  slot: str,
  options: optional(object({ colour: optional(hex), stitchColour: optional(nullable(hex)) })),
});

const body = object({
  mode: oneOf("template", "blank"),
  templateId: nullable(str),
  sequence: list(entry),
  customisation,
});

export function parseBuild(value: unknown, catalog: Catalog): ParseResult {
  const error = (code: ParseErrorCode, path: string): ParseResult => ({ ok: false, error: { code, path } });
  const data = value as Partial<Build> | null;
  if (data?.schema !== "watchmod.build") return error("wrongSchema", "schema");
  // Migrations from older versions go here.
  if (data.version !== 1) return error("unsupportedVersion", "version");

  try {
    body(data, "build");
    const build = structuredClone(data) as Build;
    const uids = new Set<string>();
    build.sequence.forEach((e, i) => {
      const part = catalog.parts.get(e.partId);
      if (!part) fail(`build.sequence[${i}].partId`);
      if (slotForCategory(catalog.rules, part!.category) !== e.slot) fail(`build.sequence[${i}].slot`);
      if (uids.has(e.uid)) fail(`build.sequence[${i}].uid`);
      uids.add(e.uid);
    });
    const duplicate = validateSequence(build.sequence, catalog).find((v) => v.code === "duplicate");
    if (duplicate) fail(`build.sequence[${duplicate.stepIndex}]`);
    const bad = validateCustomisation(build.customisation)[0];
    if (bad) fail(`build.customisation.${bad.targetId}`);
    return { ok: true, build };
  } catch (e) {
    if (e instanceof Invalid) return error("invalidShape", e.message);
    throw e;
  }
}

export function fromJSON(text: string, catalog: Catalog): ParseResult {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, error: { code: "invalidJson", path: "" } };
  }
  return parseBuild(value, catalog);
}
