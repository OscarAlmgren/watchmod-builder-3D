// All lengths are millimetres. Angles are degrees, clockwise from 12 o'clock.

export type SlotId =
  | "case" | "movement" | "dial" | "chapterRing" | "hourHand" | "minuteHand" | "secondHand"
  | "crystal" | "crown" | "bezel" | "strap";

export type Category =
  | "case" | "movement" | "dial" | "chapterRing" | "hand.hour" | "hand.minute" | "hand.second"
  | "crystal" | "crown" | "bezel" | "strap";

export type MovementFunction =
  | "automatic" | "hacking" | "handWind" | "date" | "day-date" | "gmt" | "24h" | "openHeart" | "skeleton";

// --- Catalogue ---------------------------------------------------------------

export interface AttachPoint {
  id: string;
  position: [number, number, number];
}

export interface Placeholder {
  placeholder?: boolean;
  placeholderFields?: string[];
}

export interface Part extends Placeholder {
  id: string;
  name: string;
  nameSv?: string;
  /** Parts sold together, e.g. a hand set. */
  set?: string;
  category: Category;
  dimensions: Record<string, number>;
  attachPoints: AttachPoint[];
  requires?: Rule[];
  defaultColour: string;
  geometry: { recipe: string; params?: Record<string, unknown>; glbUrl?: string };
  mass?: number;
  lugWidthMm?: number;
  functions?: MovementFunction[];
  /** Reference model the movement was first used in. */
  source?: string;
  material?: string;
  perimeterMm?: number;
  lengthMm?: number;
  stitchable?: boolean;
  /** Dials only: the look this dial arrives with. Falls back to the default customisation. */
  dialDefaults?: Pick<Customisation, "dial" | "indices" | "texts">;
}

// --- Rules -------------------------------------------------------------------

export type Rule =
  | { type: "requires"; slot: SlotId }
  | { type: "after"; slot: SlotId }
  | { type: "matchField"; field: "lugWidthMm"; slot: SlotId; otherField: "lugWidthMm" }
  | { type: "requiresFunction"; slot: SlotId; function: MovementFunction };

export type GlobalRule = { type: "uniquePart" } | { type: "maxPerSlot"; max: number };

export interface SlotDef {
  id: SlotId;
  assemblyOrder: number;
  stackOrder: number;
  group?: string;
  categories: Category[];
  rules?: Rule[];
}

export interface RuleSet {
  principle: string;
  version: number;
  defaultDurationMs: number;
  slots: SlotDef[];
  global: GlobalRule[];
}

export type ViolationCode =
  | "missingRequirement" | "orderViolation" | "fieldMismatch" | "missingFunction" | "duplicate"
  | "unknownPart" | "outOfRange" | "textOutsideDial" | "gradientStops" | "badColour";

/** The model holds no user-facing text: the UI maps `code` + `params` to sv/en strings. */
export interface Violation {
  code: ViolationCode;
  severity: "error" | "warning";
  params: Record<string, string | number>;
  slot?: SlotId;
  partId?: string;
  stepIndex?: number;
  /** Id of the offending customisation element (index, text, ...). */
  targetId?: string;
}

// --- Build -------------------------------------------------------------------

export interface PartOptions {
  colour?: string;
  stitchColour?: string | null;
}

export interface SequenceEntry {
  uid: string;
  partId: string;
  slot: SlotId;
  options?: PartOptions;
}

export interface GradientStop {
  offset: number;
  colour: string;
}

interface Centre {
  x: number;
  y: number;
}

export type Gradient =
  | { type: "linear"; stops: GradientStop[]; angleDeg: number }
  | { type: "radial"; stops: GradientStop[]; centre: Centre; radius: number }
  | { type: "sunburst"; stops: GradientStop[]; centre: Centre; rays: number }
  | { type: "concentric"; stops: GradientStop[]; centre: Centre; rings: number }
  | { type: "conic"; stops: GradientStop[]; centre: Centre; startAngleDeg: number };

export type Fill = { type: "solid"; colour: string } | Gradient;

export type IndexShape = "applied" | "baton" | "arabic";

export interface IndexStyle {
  shape: IndexShape;
  colour: string;
  heightMm: number;
  lume: boolean;
}

export type IndexPosition = { kind: "clock"; hour: number } | { kind: "angle"; deg: number };

export type DialIndex = { id: string; position: IndexPosition } & Partial<IndexStyle>;

export interface TextElement {
  id: string;
  content: string;
  fontFamily: string;
  sizeMm: number;
  colour: string;
  xMm: number;
  yMm: number;
  rotationDeg: number;
}

export const LUMINOUS_COLOURS = { lightGreen: "#b8f5c8", lightBlue: "#a8d8f0" } as const;
export type Luminous = keyof typeof LUMINOUS_COLOURS;

export interface Customisation {
  luminous: Luminous;
  dial: { fill: Fill; texture: "smooth" | "grain" };
  indices: { defaults: IndexStyle; items: DialIndex[] };
  texts: TextElement[];
}

export interface Build {
  schema: "watchmod.build";
  version: 1;
  mode: "template" | "blank";
  templateId: string | null;
  /** Assembly order, and the source of truth for what is on the watch. */
  sequence: SequenceEntry[];
  customisation: Customisation;
}

export interface Template extends Placeholder {
  id: string;
  name: string;
  referenceMovement: string | null;
  metadata: Record<string, string | number>;
  build: Build;
}
