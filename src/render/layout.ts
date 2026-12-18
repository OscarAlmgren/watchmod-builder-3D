/** Where parts mount. The case declares the points; this only reads them. */
import type { Part } from "../model/types";

export type Vec3 = [number, number, number];

export interface CaseInfo {
  part: Part;
  square: boolean;
  /** Outer radius (half width for a square case). */
  radius: number;
  halfHeight: number;
  thickness: number;
  lugToLug: number;
  lugWidth: number;
  bore: number;
  point(id: string): Vec3;
}

export function caseInfo(part: Part): CaseInfo {
  const d = part.dimensions;
  const radius = (d.diameterMm ?? d.widthMm ?? 40) / 2;
  return {
    part,
    square: part.geometry.params?.shape === "square",
    radius,
    halfHeight: d.heightMm ? d.heightMm / 2 : radius,
    thickness: d.thicknessMm ?? 12,
    lugToLug: d.lugToLugMm ?? radius * 2 + 6,
    lugWidth: part.lugWidthMm ?? 20,
    bore: Number(part.geometry.params?.boreDiameterMm ?? radius * 1.65) / 2,
    point: (id) => part.attachPoints.find((p) => p.id === id)?.position ?? [0, 0, 0],
  };
}

/** A point on the strap, `s` millimetres out from the lug, in the (y, z) plane. */
export function strapPath(info: CaseInfo, s: number): { y: number; z: number; angle: number } {
  const bend = 36;
  const [, y, z] = info.point("lug12");
  const angle = s / bend;
  return { y: y + bend * Math.sin(angle), z: z - bend * (1 - Math.cos(angle)), angle };
}
