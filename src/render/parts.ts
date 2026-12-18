/**
 * Procedural part factories. Each returns an object whose origin is the part's mount point.
 * Watch lies in the XY plane: +y is 12 o'clock, +x is 3 o'clock, +z is towards the viewer.
 */
import * as THREE from "three";
import { TextGeometry } from "three/examples/jsm/geometries/TextGeometry.js";
import { Font } from "three/examples/jsm/loaders/FontLoader.js";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { indexAngle, resolveIndex } from "../model/customisation";
import type { Pick } from "../model/tree";
import { LUMINOUS_COLOURS, type Customisation, type Part, type PartOptions, type SlotId } from "../model/types";
import digits from "./digits.json";
import { strapPath, type CaseInfo } from "./layout";
import { Scope } from "./resources";
import { bezelTexture, dialTexture, strapBump, textTexture } from "./textures";

export interface BuildContext {
  scope: Scope;
  slot: SlotId;
  options: PartOptions;
  /** The case the watch is laid out around. */
  layout: CaseInfo;
  customisation: Customisation;
  /** Studio view: physical materials and crisp edges. */
  studio?: boolean;
}

const font = new Font(digits as unknown as ConstructorParameters<typeof Font>[0]);
const TAU = Math.PI * 2;
const rad = (deg: number) => (deg * Math.PI) / 180;

// --- Helpers -----------------------------------------------------------------

type Finish = "metal" | "matte" | "lume" | "glass";

function material(ctx: BuildContext, finish: Finish, colour: string, extra: { map?: string } = {}) {
  return ctx.scope.get(`mat:${finish}:${colour}:${extra.map ?? ""}:${ctx.studio}`, () => {
    if (finish === "glass" && ctx.studio) {
      // Black and additive: the glass adds its reflections and nothing else.
      return new THREE.MeshPhysicalMaterial({
        color: "#000000", transparent: true, blending: THREE.AdditiveBlending, roughness: 0.04, metalness: 0,
        ior: 1.77, envMapIntensity: 0.5, depthWrite: false,
      });
    }
    if (finish === "glass") {
      return new THREE.MeshPhysicalMaterial({
        color: colour, transparent: true, opacity: 0.05, roughness: 0, metalness: 0,
        depthWrite: false, side: THREE.DoubleSide,
      });
    }
    return new THREE.MeshStandardMaterial({
      color: colour,
      metalness: finish === "metal" ? (ctx.studio ? 1 : 0.9) : 0,
      roughness: finish === "metal" ? (ctx.studio ? 0.24 : 0.42) : ctx.studio ? 0.55 : 0.75,
      emissive: finish === "lume" ? colour : "#000000",
      emissiveIntensity: finish === "lume" ? (ctx.studio ? 0.06 : 0.25) : 1,
    });
  });
}

const geometry = <T extends THREE.BufferGeometry>(ctx: BuildContext, key: string, make: () => T): T =>
  ctx.scope.get(`geo:${key}`, make);

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}

/** A cylinder standing along z, with its base at z = 0. */
function disc(ctx: BuildContext, r: number, h: number, segments = 72, open = false) {
  return geometry(ctx, `disc:${r}:${h}:${segments}:${open}`, () =>
    new THREE.CylinderGeometry(r, r, h, segments, 1, open).rotateX(Math.PI / 2).translate(0, 0, h / 2),
  );
}

/** Revolves (radius, z) points around the z axis. */
function lathe(ctx: BuildContext, points: [number, number][]) {
  return geometry(ctx, `lathe:${points.join(";")}:${ctx.studio}`, () => {
    const g = new THREE.LatheGeometry(points.map(([r, z]) => new THREE.Vector2(r, z)), 96).rotateX(Math.PI / 2);
    return ctx.studio ? toCreasedNormals(g, Math.PI / 5) : g;
  });
}

const box = (ctx: BuildContext, x: number, y: number, z: number) =>
  geometry(ctx, `box:${x}:${y}:${z}`, () => new THREE.BoxGeometry(x, y, z));

export function roundedRect(width: number, height: number, radius: number, path: THREE.Path = new THREE.Shape()) {
  const w = width / 2;
  const h = height / 2;
  path.moveTo(-w + radius, -h);
  path.lineTo(w - radius, -h).quadraticCurveTo(w, -h, w, -h + radius);
  path.lineTo(w, h - radius).quadraticCurveTo(w, h, w - radius, h);
  path.lineTo(-w + radius, h).quadraticCurveTo(-w, h, -w, h - radius);
  path.lineTo(-w, -h + radius).quadraticCurveTo(-w, -h, -w + radius, -h);
  return path as THREE.Shape;
}

function extrude(ctx: BuildContext, key: string, shape: () => THREE.Shape, depth: number, bevel = 0) {
  return geometry(ctx, `extrude:${key}:${depth}:${bevel}`, () =>
    new THREE.ExtrudeGeometry(shape(), {
      depth, curveSegments: 24, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2,
    }),
  );
}

function instances(geo: THREE.BufferGeometry, mat: THREE.Material, matrices: THREE.Matrix4[]) {
  const result = new THREE.InstancedMesh(geo, mat, matrices.length);
  matrices.forEach((m, i) => result.setMatrixAt(i, m));
  return result;
}

const matrixAt = (x: number, y: number, z: number, rz = 0, rx = 0) =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, rz, "ZYX")),
    new THREE.Vector3(1, 1, 1),
  );

const num = (part: Part, key: string, fallback: number) => part.dimensions[key] ?? fallback;
const param = (part: Part, key: string, fallback = ""): string => String(part.geometry.params?.[key] ?? fallback);
const flag = (part: Part, key: string): boolean => part.geometry.params?.[key] === true;

// --- Case --------------------------------------------------------------------

function lug(ctx: BuildContext, info: CaseInfo, y0: number, seat: number) {
  const end = info.lugToLug / 2;
  const zb = -info.thickness / 2;
  return geometry(ctx, `lug:${info.part.id}`, () => {
    const s = new THREE.Shape();
    s.moveTo(y0, seat - 1.4);
    s.quadraticCurveTo(end - 1, seat - 2, end, zb + 4.4);
    s.lineTo(end - 0.6, zb + 2.8);
    s.lineTo(y0, zb + 1.6);
    // Shape is drawn in (y, z) and extruded along x.
    return new THREE.ExtrudeGeometry(s, { depth: 2.4, bevelEnabled: true, bevelSize: 0.3, bevelThickness: 0.3 })
      .translate(0, 0, -1.2)
      .applyMatrix4(new THREE.Matrix4().set(0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1));
  });
}

function buildCase(part: Part, ctx: BuildContext, info: CaseInfo): THREE.Object3D {
  const group = new THREE.Group();
  const colour = ctx.options.colour ?? part.defaultColour;
  const steel = material(ctx, "metal", colour);
  const zb = -info.thickness / 2;
  const seat = info.point("crystal")[2];
  const { radius: r, bore } = info;
  const glassRadius = bore * 0.78;

  if (info.square) {
    const body = () => {
      const s = roundedRect(r * 2 - 1.6, info.halfHeight * 2 - 1.6, 13);
      s.holes.push(roundedRect(bore * 2, bore * 2, 5, new THREE.Path()));
      return s;
    };
    group.add(mesh(extrude(ctx, `case:${part.id}`, body, seat - zb - 1.8, 0.8), steel, 0, 0, zb + 1.8));
  } else {
    group.add(mesh(lathe(ctx, [
      [bore, zb + 1], [r - 1.4, zb + 1], [r, zb + 2.8], [r, seat - 1.2], [r - 0.7, seat], [bore, seat], [bore, zb + 1],
    ]), steel));
    if (flag(part, "rim")) {
      group.add(mesh(lathe(ctx, [[r - 0.7, seat], [bore + 1, seat + 0.9], [bore, seat + 0.9], [bore, seat]]), steel));
    }
  }

  // See-through caseback
  group.add(mesh(lathe(ctx, [[glassRadius, zb], [r - 2.4, zb], [r - 1.4, zb + 1], [glassRadius, zb + 1], [glassRadius, zb]]), steel));
  const back = mesh(disc(ctx, glassRadius, 0.4), material(ctx, "glass", "#dfefff"), 0, 0, zb + 0.2);
  back.userData.glass = true;
  group.add(back);
  if (param(part, "caseback", "") === "six-screw") {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      const d = (glassRadius + r - 2) / 2;
      group.add(mesh(disc(ctx, 0.8, 0.4, 16), material(ctx, "metal", "#6d7178"), Math.cos(a) * d, Math.sin(a) * d, zb - 0.3));
    }
  }

  const x = info.lugWidth / 2 + 1.5;
  const y0 = info.square ? info.halfHeight - 3 : Math.sqrt(Math.max(0, r * r - x * x)) - 1.5;
  const lugGeometry = lug(ctx, info, y0, seat);
  for (const turn of [0, Math.PI]) {
    for (const side of [-x, x]) {
      const half = new THREE.Group();
      half.add(mesh(lugGeometry, steel, side, 0, 0));
      half.rotation.z = turn;
      group.add(half);
    }
  }
  return group;
}

// --- Movement ----------------------------------------------------------------

function gear(ctx: BuildContext, mat: THREE.Material, r: number, x: number, y: number, z: number) {
  const g = new THREE.Group();
  g.add(mesh(geometry(ctx, `torus:${r}`, () => new THREE.TorusGeometry(r, 0.35, 8, 36)), mat));
  for (let i = 0; i < 3; i++) {
    const spoke = mesh(box(ctx, r * 2, 0.35, 0.3), mat);
    spoke.rotation.z = (i / 3) * Math.PI;
    g.add(spoke);
  }
  g.position.set(x, y, z);
  return g;
}

function buildMovement(part: Part, ctx: BuildContext): THREE.Object3D {
  const group = new THREE.Group();
  const r = num(part, "diameterMm", 27.4) / 2;
  const h = num(part, "heightMm", 5.32);
  const style = param(part, "style", "plain");
  const plate = material(ctx, "metal", ctx.options.colour ?? part.defaultColour);
  const brass = material(ctx, "metal", "#c8a45a");
  const dark = material(ctx, "metal", "#4a4d53");

  if (style === "skeleton") {
    group.add(mesh(lathe(ctx, [[r - 2.2, 0], [r, 0], [r, h], [r - 2.2, h], [r - 2.2, 0]]), plate));
    for (const a of [0.4, 1.9, 3.3]) {
      const bridge = mesh(box(ctx, r * 2 - 4, 1.8, 0.8), plate, 0, 0, 1.2);
      bridge.rotation.z = a;
      group.add(bridge);
    }
    group.add(gear(ctx, brass, 4.6, -5, 4, h - 1.4), gear(ctx, brass, 3.4, 5, 3.5, h - 1), gear(ctx, dark, 4, 0, -6.5, h - 0.8));
  } else {
    group.add(mesh(disc(ctx, r, h - 0.3), plate));
    group.add(gear(ctx, brass, 3.6, 0, -7, h));
    if (style === "openHeart") group.add(mesh(disc(ctx, 4.4, 0.1, 40), dark, 0, -7, h - 0.3), gear(ctx, brass, 2.4, 0, -7, h - 0.1));
  }

  // Rotor, seen through the caseback
  const rotor = geometry(ctx, "rotor", () => new THREE.CylinderGeometry(r - 1.5, r - 1.5, 0.5, 48, 1, false, 0, Math.PI).rotateX(Math.PI / 2));
  group.add(mesh(rotor, plate, 0, 0, -0.4), mesh(disc(ctx, 2, 0.4, 24), dark, 0, 0, -0.8));

  const fns = part.functions ?? [];
  const ring = (inner: number, outer: number, z: number, colour: string) =>
    mesh(geometry(ctx, `ring:${inner}:${outer}`, () => new THREE.RingGeometry(inner, outer, 64)), material(ctx, "matte", colour), 0, 0, z);
  if (fns.includes("date")) group.add(ring(10.6, 12.6, h + 0.02, "#f0efe8"));
  if (fns.includes("day-date")) group.add(ring(8.4, 10.3, h + 0.04, "#d9d8d0"));
  if (fns.includes("24h")) group.add(ring(2.4, 3.6, h + 0.06, "#e8772e"));

  group.add(mesh(box(ctx, 3, 1, 1), dark, r + 1, 0, h / 2)); // stem stub
  group.add(mesh(disc(ctx, 0.6, 1.8, 16), dark, 0, 0, h - 0.3)); // centre arbor
  return group;
}

// --- Dial --------------------------------------------------------------------

function buildDial(part: Part, ctx: BuildContext): THREE.Object3D {
  const group = new THREE.Group();
  const square = param(part, "shape", "round") === "square";
  const d = num(part, "diameterMm", 29);
  const { dial, indices, texts, luminous } = ctx.customisation;
  const face = { fill: dial.fill, texture: dial.texture, dateWindow: param(part, "dateWindow", "none") as "none" | "date" | "day-date" };

  const outline = () =>
    square ? roundedRect(d, d, 5) : new THREE.Shape().absarc(0, 0, d / 2, 0, TAU, false);
  const faceGeometry = geometry(ctx, `dialface:${square}:${d}`, () => {
    const g = new THREE.ShapeGeometry(outline(), 64);
    const uv = g.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / d + 0.5, uv.getY(i) / d + 0.5);
    return g;
  });
  const key = JSON.stringify(face);
  const map = ctx.scope.get(`tex:dial:${key}`, () => dialTexture(face));
  const faceMaterial = ctx.scope.get(`mat:dial:${key}:${ctx.studio}`, () =>
    new THREE.MeshStandardMaterial({ map, roughness: ctx.studio ? 0.5 : 0.85, metalness: 0 }));

  const base = new THREE.Group();
  base.add(mesh(extrude(ctx, `dialbase:${square}:${d}`, outline, 0.38), material(ctx, "metal", "#777b80")));
  base.add(mesh(faceGeometry, faceMaterial, 0, 0, 0.4));
  group.add(base);

  const top = 0.4;
  const radius = (d / 2) * (square ? 0.76 : 0.79);
  const lumeColour = LUMINOUS_COLOURS[luminous];
  for (const item of indices.items) {
    const style = resolveIndex(ctx.customisation, item);
    const angle = indexAngle(item.position);
    const height = Math.max(style.heightMm, 0.02);
    const metal = material(ctx, "metal", style.colour);
    const lume = material(ctx, "lume", lumeColour);
    const index = new THREE.Group();
    index.position.set(Math.sin(rad(angle)) * radius, Math.cos(rad(angle)) * radius, top);
    index.userData.pick = { slot: "dial", indexId: item.id } satisfies Pick;

    if (style.shape === "arabic") {
      const value = String(item.position.kind === "clock" ? item.position.hour : Math.round(angle / 30) || 12);
      const numeral = geometry(ctx, `numeral:${value}:${height}`, () => {
        const g = new TextGeometry(value, { font, size: 2.1, depth: height, curveSegments: 4 });
        g.computeBoundingBox();
        const size = g.boundingBox!.getSize(new THREE.Vector3());
        return g.translate(-size.x / 2, -size.y / 2, 0);
      });
      index.add(mesh(numeral, [style.lume ? lume : metal, metal]));
    } else {
      index.rotation.z = -rad(angle);
      if (style.shape === "baton") {
        index.add(mesh(box(ctx, 1, 2.8, height), metal, 0, 0, height / 2));
        if (style.lume) index.add(mesh(box(ctx, 0.55, 2.3, 0.04), lume, 0, 0, height + 0.02));
      } else {
        index.add(mesh(disc(ctx, 1.05, height, 32), metal));
        if (style.lume) index.add(mesh(disc(ctx, 0.75, 0.04, 32), lume, 0, 0, height));
      }
    }
    group.add(index);
  }

  for (const t of texts) {
    if (!t.content) continue;
    const textKey = JSON.stringify([t.content, t.fontFamily, t.colour, t.sizeMm]);
    const { map: textMap, width, height } = ctx.scope.get(`tex:text:${textKey}`, () => {
      const made = textTexture(t);
      return { ...made, dispose: () => made.map.dispose() };
    });
    const mat = ctx.scope.get(`mat:text:${textKey}`, () => new THREE.MeshBasicMaterial({ map: textMap, transparent: true, depthWrite: false }));
    const plane = mesh(geometry(ctx, `plane:${width}:${height}`, () => new THREE.PlaneGeometry(width, height)), mat, t.xMm, t.yMm, top + 0.03);
    plane.rotation.z = -rad(t.rotationDeg);
    plane.userData.pick = { slot: "dial", textId: t.id } satisfies Pick;
    group.add(plane);
  }
  return group;
}

// --- Chapter ring, hands -----------------------------------------------------

function buildChapterRing(part: Part, ctx: BuildContext): THREE.Object3D {
  const group = new THREE.Group();
  const outer = num(part, "outerDiameterMm", 31.5) / 2;
  const inner = num(part, "innerDiameterMm", 28.5) / 2;
  const h = num(part, "heightMm", 1.5);
  const colour = ctx.options.colour ?? part.defaultColour;
  group.add(mesh(lathe(ctx, [[inner, 0.45], [outer, h], [outer, 0], [inner, 0], [inner, 0.45]]), material(ctx, "metal", colour)));
  const slope = Math.atan2(h - 0.45, outer - inner);
  const tick = box(ctx, 0.12, (outer - inner) * 0.6, 0.04);
  const ticks = Array.from({ length: 60 }, (_, i) => {
    const a = (i / 60) * TAU;
    const r = (inner + outer) / 2;
    return matrixAt(Math.sin(a) * r, Math.cos(a) * r, (h + 0.45) / 2 + 0.04, -a, slope);
  });
  group.add(instances(tick, material(ctx, "matte", "#e6e6e0"), ticks));
  return group;
}

/** Outline of a hand pointing at 12, pivot at the origin. */
export function handShape(style: string, length: number, width: number): THREE.Shape {
  const w = width / 2;
  const points: [number, number][] =
    style === "arrow"
      ? [[-w * 0.6, -2], [w * 0.6, -2], [w * 0.6, length - 3.4], [w * 1.5, length - 3.4], [0, length], [-w * 1.5, length - 3.4], [-w * 0.6, length - 3.4]]
      : style === "dauphine"
        ? [[0, -2], [w, 0.5], [0, length], [-w, 0.5]]
        : style === "sword"
          ? [[-w * 0.5, -2], [w * 0.5, -2], [w, length - 2.2], [0, length], [-w, length - 2.2]]
          : [[-w, -3.5], [w, -3.5], [w * 0.5, length], [-w * 0.5, length]];
  return new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
}

export const HAND_ANGLES: Partial<Record<SlotId, number>> = { hourHand: 304.5, minuteHand: 57.5, secondHand: 210 };

function buildHand(part: Part, ctx: BuildContext): THREE.Object3D {
  const group = new THREE.Group();
  const style = param(part, "style", "sword");
  const length = num(part, "lengthMm", 10);
  const width = num(part, "widthMm", 1.2);
  const colour = ctx.options.colour ?? part.defaultColour;
  const metal = material(ctx, "metal", colour);
  group.add(mesh(extrude(ctx, `hand:${style}:${length}:${width}`, () => handShape(style, length, width), 0.18), metal));
  if (flag(part, "lume")) {
    const inlay = () => handShape("sword", length * 0.72, width * 0.45);
    const lume = mesh(extrude(ctx, `inlay:${length}:${width}`, inlay, 0.05), material(ctx, "lume", LUMINOUS_COLOURS[ctx.customisation.luminous]));
    lume.position.set(0, length * 0.14, 0.19);
    group.add(lume);
  }
  const tip = param(part, "tipColour", "");
  if (tip) group.add(mesh(box(ctx, width * 1.3, 3.2, 0.24), material(ctx, "matte", tip), 0, length - 1.6, 0.1));
  group.add(mesh(disc(ctx, ctx.slot === "secondHand" ? 0.6 : 1.1, 0.3, 24), metal));
  if (ctx.slot === "secondHand") group.add(mesh(disc(ctx, 0.75, 0.18, 20), metal, 0, -2.6, 0));
  group.rotation.z = -rad(HAND_ANGLES[ctx.slot] ?? 0);
  return group;
}

// --- Crystal, crown, bezel ---------------------------------------------------

function buildCrystal(part: Part, ctx: BuildContext): THREE.Object3D {
  const group = new THREE.Group();
  const glass = material(ctx, "glass", ctx.options.colour ?? part.defaultColour);
  const style = param(part, "style", "flat");
  const r = num(part, "diameterMm", 31) / 2;
  const h = num(part, "thicknessMm", num(part, "heightMm", 3));
  const edge = material(ctx, "metal", "#aab4c0");
  const add = (m: THREE.Mesh) => {
    m.userData.glass = true;
    group.add(m);
  };

  if (param(part, "shape", "round") === "square") {
    const s = () => roundedRect(r * 2, r * 2, 5);
    add(mesh(extrude(ctx, `crystal:square:${r}`, s, h), glass));
    const rim = () => {
      const shape = roundedRect(r * 2, r * 2, 5);
      shape.holes.push(roundedRect(r * 2 - 0.7, r * 2 - 0.7, 4.7, new THREE.Path()));
      return shape;
    };
    group.add(mesh(extrude(ctx, `crystalrim:square:${r}`, rim, 0.25), edge, 0, 0, h));
  } else {
    if (style === "curved") {
      const dome: [number, number][] = [[r, 0], [r, h * 0.45]];
      for (let i = 1; i <= 8; i++) {
        const a = ((i / 8) * Math.PI) / 2;
        dome.push([Math.max(0.001, r * Math.cos(a)), h * 0.45 + h * 0.55 * Math.sin(a)]);
      }
      add(mesh(lathe(ctx, dome), glass));
    } else {
      add(mesh(disc(ctx, r, h, 96, true), glass));
      add(mesh(disc(ctx, r, 0.15), glass, 0, 0, h - 0.15));
    }
    const rimZ = style === "curved" ? h * 0.45 : h;
    group.add(mesh(geometry(ctx, `rim:${r}`, () => new THREE.TorusGeometry(r, 0.18, 8, 96)), edge, 0, 0, rimZ));
  }
  return group;
}

function buildCrown(part: Part, ctx: BuildContext): THREE.Object3D {
  const group = new THREE.Group();
  const r = num(part, "diameterMm", 6) / 2;
  const length = num(part, "lengthMm", 3);
  const knurled = flag(part, "knurled");
  const metal = material(ctx, "metal", ctx.options.colour ?? part.defaultColour);
  const along = (radius: number, h: number, segments: number) =>
    geometry(ctx, `axle:${radius}:${h}:${segments}`, () => new THREE.CylinderGeometry(radius, radius, h, segments).rotateZ(Math.PI / 2).translate(h / 2, 0, 0));
  group.add(mesh(along(r * 0.45, 1.2, 24), metal));
  group.add(mesh(along(r, length, knurled ? 20 : 48), metal, 1, 0, 0));
  if (knurled) {
    const ridges = Array.from({ length: 20 }, (_, i) => {
      const a = (i / 20) * TAU;
      return matrixAt(1 + length / 2, Math.cos(a) * r, Math.sin(a) * r, 0, a);
    });
    group.add(instances(box(ctx, length * 0.9, 0.35, 0.35), metal, ridges));
  }
  const [x, y] = ctx.layout.point("crown");
  group.rotation.z = Math.atan2(y, x);
  return group;
}

function buildBezel(part: Part, ctx: BuildContext): THREE.Object3D {
  const group = new THREE.Group();
  const outer = num(part, "outerDiameterMm", 40) / 2;
  const inner = num(part, "innerDiameterMm", 32) / 2;
  const h = num(part, "heightMm", 2.2);
  const dive = param(part, "style", "plain") === "dive";
  const colour = ctx.options.colour ?? (dive ? "#c4c8ce" : part.defaultColour);
  const metal = material(ctx, "metal", colour);
  group.add(mesh(lathe(ctx, [[inner, 0], [outer, 0], [outer, h * 0.6], [outer - 0.7, h], [inner + 0.3, h], [inner, h * 0.6], [inner, 0]]), metal));
  if (dive) {
    const ridges = Array.from({ length: 90 }, (_, i) => {
      const a = (i / 90) * TAU;
      return matrixAt(Math.sin(a) * outer, Math.cos(a) * outer, h * 0.3, -a);
    });
    group.add(instances(box(ctx, 0.7, 0.7, h * 0.6), metal, ridges));
    const insertColour = ctx.options.colour ? ctx.options.colour : "#ffffff";
    const map = ctx.scope.get("tex:bezel", bezelTexture);
    const insertMaterial = ctx.scope.get(`mat:bezel:${insertColour}:${ctx.studio}`, () =>
      new THREE.MeshStandardMaterial({ map, color: insertColour, roughness: ctx.studio ? 0.32 : 0.65, metalness: 0 }));
    const insert = geometry(ctx, `insert:${inner}:${outer}`, () => {
      const g = new THREE.RingGeometry(inner + 0.5, outer - 0.9, 96);
      const position = g.getAttribute("position");
      const uv = g.getAttribute("uv");
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, position.getX(i) / (2 * (outer - 0.9)) + 0.5, position.getY(i) / (2 * (outer - 0.9)) + 0.5);
      }
      return g;
    });
    group.add(mesh(insert, insertMaterial, 0, 0, h + 0.02));
  }
  return group;
}

// --- Strap -------------------------------------------------------------------

/** A flat band following `strapPath`, from the lug outwards. */
function ribbon(info: CaseInfo, length: number, width: number, thickness: number, offsetX = 0, lift = 0) {
  const segments = 32;
  const corners: THREE.Vector3[][] = [];
  for (let i = 0; i <= segments; i++) {
    const s = (i / segments) * length;
    const { y, z, angle } = strapPath(info, s);
    const w = (width * (1 - 0.14 * (i / segments))) / 2;
    const at = (x: number, n: number) => new THREE.Vector3(offsetX + x, y + Math.sin(angle) * n, z + Math.cos(angle) * n);
    corners.push([at(-w, lift + thickness / 2), at(w, lift + thickness / 2), at(w, lift - thickness / 2), at(-w, lift - thickness / 2)]);
  }
  const positions: number[] = [];
  const uvs: number[] = [];
  const quad = (p: THREE.Vector3[], v0: number, v1: number) => {
    const uv = [[0, v0], [1, v0], [1, v1], [0, v1]];
    for (const i of [0, 1, 2, 0, 2, 3]) {
      positions.push(...p[i]!.toArray());
      uvs.push(...uv[i]!);
    }
  };
  for (let i = 0; i < segments; i++) {
    const a = corners[i]!;
    const b = corners[i + 1]!;
    const v0 = ((i / segments) * length) / 24;
    const v1 = (((i + 1) / segments) * length) / 24;
    for (let side = 0; side < 4; side++) {
      const next = (side + 1) % 4;
      quad([a[side]!, a[next]!, b[next]!, b[side]!], v0, v1);
    }
  }
  quad([...corners[segments]!].reverse(), 0, 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

/** Position and tilt of something sitting on the strap, `s` millimetres out. */
function onStrap(info: CaseInfo, s: number, x: number, lift: number): THREE.Matrix4 {
  const { y, z, angle } = strapPath(info, s);
  return matrixAt(x, y + Math.sin(angle) * lift, z + Math.cos(angle) * lift, 0, -angle);
}

/** Two halves named after their lugs; the 6 o'clock half is the 12 o'clock one turned around. */
function buildStrap(part: Part, ctx: BuildContext): THREE.Object3D {
  const group = new THREE.Group();
  const info = ctx.layout;
  const type = param(part, "type", "rubber");
  const colour = ctx.options.colour ?? part.defaultColour;
  const width = part.lugWidthMm ?? 20;
  const thickness = num(part, "thicknessMm", 2.4);
  const total = part.lengthMm ?? part.perimeterMm ?? 200;
  const key = `${part.id}:${info.part.id}`;
  const bump = type === "nylon" ? "weave" : type === "leather" ? "croc" : null;
  const bumpMap = bump ? ctx.scope.get(`tex:bump:${bump}`, () => strapBump(bump)) : null;
  const surface = bump
    ? ctx.scope.get(`mat:strap:${bump}:${colour}`, () =>
        new THREE.MeshStandardMaterial({ color: colour, bumpMap, bumpScale: 1.2, roughness: bump === "croc" ? 0.55 : 0.85 }))
    : material(ctx, type === "bracelet" ? "metal" : "matte", colour);
  const steel = material(ctx, "metal", "#bfc3ca");

  for (const [name, turn, length] of [["lug12", 0, total * 0.3], ["lug6", Math.PI, total * 0.36]] as const) {
    const half = new THREE.Group();
    half.name = name;
    half.rotation.z = turn;
    const band = new THREE.Group();
    half.add(band);

    if (type === "bracelet") {
      const pitch = 3.4;
      const rows = Math.floor(length / pitch);
      const centre: THREE.Matrix4[] = [];
      const outer: THREE.Matrix4[] = [];
      for (let i = 0; i < rows; i++) {
        const s = (i + 0.5) * pitch;
        centre.push(onStrap(info, s, 0, 0.15));
        outer.push(onStrap(info, s, -width * 0.335, 0), onStrap(info, s, width * 0.335, 0));
      }
      band.add(instances(box(ctx, width * 0.34, pitch * 0.92, thickness), material(ctx, "metal", "#e2e5ea"), centre));
      band.add(instances(box(ctx, width * 0.31, pitch * 0.92, thickness), surface, outer));
    } else {
      band.add(mesh(geometry(ctx, `ribbon:${key}:${name}:${ctx.studio}`, () => {
        const g = ribbon(info, length, width, thickness);
        return ctx.studio ? toCreasedNormals(g, Math.PI / 5) : g;
      }), surface));
      if (type === "rubber") {
        for (const x of [-width * 0.22, width * 0.22]) {
          band.add(mesh(geometry(ctx, `rib:${key}:${name}:${x}`, () => ribbon(info, length * 0.92, 1.6, 0.6, x, thickness / 2)), surface));
        }
      }
      if (type === "leather") {
        const stitch = material(ctx, "matte", ctx.options.stitchColour ?? "#d8d0c0");
        const marks: THREE.Matrix4[] = [];
        for (let s = 2; s < length - 1; s += 2.2) {
          const inset = (width * (1 - (0.14 * s) / length)) / 2 - 1.2;
          marks.push(onStrap(info, s, -inset, thickness / 2), onStrap(info, s, inset, thickness / 2));
        }
        band.add(instances(box(ctx, 0.35, 1.3, 0.25), stitch, marks));
      }
      if (type === "nylon" && name === "lug6") {
        for (const s of [length * 0.45, length * 0.6]) {
          const keeper = mesh(box(ctx, width * 0.95, 2.6, thickness + 1.2), steel);
          keeper.applyMatrix4(onStrap(info, s, 0, 0));
          band.add(keeper);
        }
      }
    }

    // Buckle, or the folding clasp of a bracelet, at the 6 o'clock end
    if (name === "lug6") {
      const clasp = new THREE.Group();
      const w = width * 0.9;
      if (type === "bracelet") clasp.add(mesh(box(ctx, w, 9, thickness + 1), steel));
      else {
        clasp.add(mesh(box(ctx, w, 1.2, 1.6), steel, 0, 3, 0), mesh(box(ctx, w, 1.2, 1.6), steel, 0, -3, 0));
        clasp.add(mesh(box(ctx, 1.2, 7, 1.6), steel, -w / 2 + 0.6, 0, 0), mesh(box(ctx, 1.2, 7, 1.6), steel, w / 2 - 0.6, 0, 0));
      }
      clasp.applyMatrix4(onStrap(info, length + 3, 0, 0));
      band.add(clasp);
    }
    group.add(half);
  }
  return group;
}

// --- Entry point -------------------------------------------------------------

export function buildPart(part: Part, ctx: BuildContext, ownCase: CaseInfo): THREE.Object3D {
  switch (part.geometry.recipe) {
    case "case": return buildCase(part, ctx, ownCase);
    case "movement": return buildMovement(part, ctx);
    case "dial": return buildDial(part, ctx);
    case "chapterRing": return buildChapterRing(part, ctx);
    case "hand": return buildHand(part, ctx);
    case "crystal": return buildCrystal(part, ctx);
    case "crown": return buildCrown(part, ctx);
    case "bezel": return buildBezel(part, ctx);
    case "strap": return buildStrap(part, ctx);
    default: throw new Error(`Unknown geometry recipe: ${part.geometry.recipe}`);
  }
}

/** Instanced meshes own GPU buffers that the shared pool does not track. */
export function disposeObject(object: THREE.Object3D): void {
  object.traverse((child) => {
    if (child instanceof THREE.InstancedMesh) child.dispose();
  });
  object.removeFromParent();
}
