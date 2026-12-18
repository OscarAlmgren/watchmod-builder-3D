/** Canvas textures for gradients, dials, text, bezel inserts and strap surfaces. */
import * as THREE from "three";
import type { Fill, TextElement } from "../model/types";

type Ctx = CanvasRenderingContext2D;

function canvas(width: number, height = width): [HTMLCanvasElement, Ctx] {
  const element = document.createElement("canvas");
  element.width = width;
  element.height = height;
  return [element, element.getContext("2d")!];
}

function texture(element: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(element);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Paints a fill over a size × size square. Also used for the preview swatch in the UI. */
export function drawFill(ctx: Ctx, size: number, fill: Fill): void {
  const half = size / 2;
  if (fill.type === "solid") {
    ctx.fillStyle = fill.colour;
    ctx.fillRect(0, 0, size, size);
    return;
  }
  const cx = fill.type === "linear" ? half : half + fill.centre.x * half;
  const cy = fill.type === "linear" ? half : half - fill.centre.y * half;
  const stops = (gradient: CanvasGradient, map: (offset: number) => number = (o) => o) => {
    for (const s of fill.stops) gradient.addColorStop(Math.min(1, Math.max(0, map(s.offset))), s.colour);
    return gradient;
  };
  const paint = (style: CanvasGradient) => {
    ctx.fillStyle = style;
    ctx.fillRect(0, 0, size, size);
  };

  switch (fill.type) {
    case "linear": {
      const a = (fill.angleDeg * Math.PI) / 180;
      const dx = Math.sin(a) * half;
      const dy = -Math.cos(a) * half;
      paint(stops(ctx.createLinearGradient(half - dx, half - dy, half + dx, half + dy)));
      break;
    }
    case "radial":
      paint(stops(ctx.createRadialGradient(cx, cy, 0, cx, cy, fill.radius * half)));
      break;
    case "conic":
      paint(stops(ctx.createConicGradient(((fill.startAngleDeg - 90) * Math.PI) / 180, cx, cy)));
      break;
    case "sunburst": {
      // Each ray runs through the stops and back, so neighbouring rays meet without a seam.
      const gradient = ctx.createConicGradient(-Math.PI / 2, cx, cy);
      const rays = Math.round(fill.rays);
      for (let i = 0; i < rays; i++) {
        for (const s of fill.stops) gradient.addColorStop((i + s.offset / 2) / rays, s.colour);
        for (const s of [...fill.stops].reverse()) gradient.addColorStop((i + 1 - s.offset / 2) / rays, s.colour);
      }
      paint(gradient);
      break;
    }
    case "concentric": {
      const rings = Math.round(fill.rings);
      const reach = half * Math.SQRT2;
      const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, reach);
      for (let i = 0; i < rings; i++) {
        for (const s of fill.stops) gradient.addColorStop((i + s.offset) / rings, s.colour);
      }
      paint(gradient);
      break;
    }
  }
}

export interface DialFace {
  fill: Fill;
  texture: "smooth" | "grain";
  dateWindow: "none" | "date" | "day-date";
}

export function dialTexture({ fill, texture: surface, dateWindow }: DialFace): THREE.CanvasTexture {
  const size = 1024;
  const [element, ctx] = canvas(size);
  drawFill(ctx, size, fill);
  if (surface === "grain") {
    let seed = 1;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647; // stable between redraws
    for (let i = 0; i < 26000; i++) {
      ctx.fillStyle = random() > 0.5 ? "rgba(255,255,255,0.09)" : "rgba(0,0,0,0.09)";
      ctx.fillRect(random() * size, random() * size, 3, 3);
    }
  }
  // Minute track
  ctx.strokeStyle = "rgba(128,128,128,0.8)";
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const inner = i % 5 === 0 ? 0.925 : 0.95;
    ctx.lineWidth = i % 5 === 0 ? 6 : 3;
    ctx.beginPath();
    ctx.moveTo(size / 2 + Math.sin(a) * size * 0.5 * inner, size / 2 - Math.cos(a) * size * 0.5 * inner);
    ctx.lineTo(size / 2 + Math.sin(a) * size * 0.485, size / 2 - Math.cos(a) * size * 0.485);
    ctx.stroke();
  }
  if (dateWindow !== "none") {
    const boxes = dateWindow === "day-date" ? ["MON", "27"] : ["27"];
    let x = size * 0.89;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "600 46px Inter, sans-serif";
    for (const value of boxes.reverse()) {
      const width = value.length * 30 + 28;
      x -= width;
      ctx.fillStyle = "#f4f4f0";
      ctx.fillRect(x, size / 2 - 36, width, 72);
      ctx.fillStyle = "#111";
      ctx.fillText(value, x + width / 2, size / 2 + 3);
      x -= 8;
    }
  }
  return texture(element);
}

/** A text element on its own transparent plane, with the plane's size in millimetres. */
export function textTexture(t: TextElement): { map: THREE.CanvasTexture; width: number; height: number } {
  const px = 96;
  const font = `600 ${px}px "${t.fontFamily.replace(/"/g, "")}", sans-serif`;
  const measure = canvas(1)[1];
  measure.font = font;
  const width = Math.min(2048, Math.max(8, Math.ceil(measure.measureText(t.content).width) + 12));
  const height = Math.ceil(px * 1.35);
  const [element, ctx] = canvas(width, height);
  ctx.font = font;
  ctx.fillStyle = t.colour;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(t.content, width / 2, height / 2);
  const scale = t.sizeMm / px;
  return { map: texture(element), width: width * scale, height: height * scale };
}

export function bezelTexture(): THREE.CanvasTexture {
  const size = 512;
  const [element, ctx] = canvas(size);
  ctx.fillStyle = "#141619";
  ctx.fillRect(0, 0, size, size);
  ctx.translate(size / 2, size / 2);
  ctx.fillStyle = "#e8e8e4";
  ctx.font = "600 34px Inter, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let minute = 0; minute < 60; minute++) {
    ctx.save();
    ctx.rotate((minute / 60) * Math.PI * 2);
    if (minute === 0) {
      ctx.beginPath();
      ctx.moveTo(-18, -246);
      ctx.lineTo(18, -246);
      ctx.lineTo(0, -208);
      ctx.fill();
    } else if (minute % 10 === 0) ctx.fillText(String(minute), 0, -228);
    else if (minute % 5 === 0 || minute < 15) ctx.fillRect(-3, -244, 6, minute % 5 === 0 ? 34 : 18);
    ctx.restore();
  }
  return texture(element);
}

/** Greyscale bump map for strap surfaces. */
export function strapBump(kind: "croc" | "weave"): THREE.CanvasTexture {
  const [element, ctx] = canvas(128, 256);
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, 128, 256);
  if (kind === "weave") {
    for (let y = 0; y < 256; y += 8) {
      for (let x = 0; x < 128; x += 8) {
        ctx.fillStyle = (x + y) % 16 === 0 ? "#b0b0b0" : "#585858";
        ctx.fillRect(x, y, 7, 7);
      }
    }
  } else {
    ctx.strokeStyle = "#202020";
    ctx.lineWidth = 4;
    for (let row = 0, y = 0; y < 256; row++, y += 32) {
      for (let x = row % 2 ? -18 : 0; x < 128; x += 36) {
        ctx.fillStyle = "#b8b8b8";
        ctx.beginPath();
        ctx.roundRect(x + 3, y + 3, 31, 27, 10);
        ctx.fill();
        ctx.stroke();
      }
    }
  }
  const t = new THREE.CanvasTexture(element);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (kind === "croc") t.repeat.set(1.5, 1.5);
  return t;
}
