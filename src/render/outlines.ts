/** Dashed wireframes for empty slots. Dashes, not colour, are what mark them as empty. */
import * as THREE from "three";
import type { SlotId } from "../model/types";
import { strapPath, type CaseInfo } from "./layout";
import { HAND_ANGLES, handShape, roundedRect } from "./parts";

type Point = [number, number, number];

const loop = (points: Point[]): Point[] => points.flatMap((p, i) => [p, points[(i + 1) % points.length]!]);
const path = (p: THREE.Path, z: number, divisions = 16): Point[] => loop(p.getPoints(divisions).map((v) => [v.x, v.y, z]));
const circle = (r: number, z: number): Point[] =>
  loop(Array.from({ length: 72 }, (_, i) => [Math.sin((i / 72) * Math.PI * 2) * r, Math.cos((i / 72) * Math.PI * 2) * r, z]));

function segments(slot: SlotId, info: CaseInfo): Point[] {
  const z = info.point(slot)[2];
  const plate = (inset: number, at: number) =>
    info.square ? path(roundedRect(info.bore * 2 - inset, info.bore * 2 - inset, 5), at) : circle(info.bore - inset / 2, at);

  switch (slot) {
    case "case": {
      const back = -info.thickness / 2;
      const body = (at: number) =>
        info.square ? path(roundedRect(info.radius * 2, info.halfHeight * 2, 13), at) : circle(info.radius, at);
      const lugs = [1, -1].flatMap((dy) =>
        [1, -1].flatMap((dx): Point[] => {
          const x = dx * (info.lugWidth / 2 + 1.5);
          return [[x, dy * (info.radius - 4), 0], [x, (dy * info.lugToLug) / 2, back + 4]];
        }),
      );
      return [...body(info.point("crystal")[2]), ...body(back), ...lugs];
    }
    case "movement": return circle(13.7, z + 2.6);
    case "dial": return plate(2.4, z);
    case "chapterRing": return [...plate(0.4, z + 0.6), ...plate(3, z + 0.3)];
    case "hourHand":
    case "minuteHand":
    case "secondHand": {
      const [length, width] = slot === "hourHand" ? [8.5, 1.8] : slot === "minuteHand" ? [12.5, 1.4] : [13.5, 0.6];
      const turn = new THREE.Vector2();
      const angle = (-(HAND_ANGLES[slot] ?? 0) * Math.PI) / 180;
      return loop(handShape("sword", length, width).getPoints().map((v) => {
        turn.copy(v).rotateAround(new THREE.Vector2(), angle);
        return [turn.x, turn.y, z];
      }));
    }
    case "crystal": return plate(-0.8, info.thickness / 2);
    case "bezel": return info.square ? [] : [...circle(info.radius - 0.3, z + 1.6), ...circle(info.bore + 0.4, z + 1.6)];
    case "crown": {
      const [x, y, cz] = info.point("crown");
      const angle = Math.atan2(y, x);
      const corner = (along: number, across: number): Point => [
        x + Math.cos(angle) * along - Math.sin(angle) * across,
        y + Math.sin(angle) * along + Math.cos(angle) * across,
        cz,
      ];
      return loop([corner(0.5, -3), corner(4.5, -3), corner(4.5, 3), corner(0.5, 3)]);
    }
    case "strap":
      return [1, -1].flatMap((dy) => {
        const side = (x: number): Point[] =>
          Array.from({ length: 13 }, (_, i) => {
            const p = strapPath(info, i * 5);
            return [x * dy, p.y * dy, p.z];
          });
        return loop([...side(-info.lugWidth / 2), ...side(info.lugWidth / 2).reverse()]);
      });
  }
}

const material = (colour: string) => new THREE.LineDashedMaterial({ color: colour, dashSize: 1.1, gapSize: 0.8 });
const normal = material("#8793a6");
const selected = material("#ff7a1a");

export function outline(slot: SlotId, info: CaseInfo, highlight: boolean): THREE.LineSegments {
  const geometry = new THREE.BufferGeometry().setFromPoints(segments(slot, info).map((p) => new THREE.Vector3(...p)));
  const line = new THREE.LineSegments(geometry, highlight ? selected : normal);
  line.computeLineDistances();
  return line;
}
