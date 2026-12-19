import { makeRng } from "../utils";

export type TextPoint = { x: number; y: number };

/**
 * 5x7 pixel font, only the glyphs the sky needs. Each string is one row,
 * top to bottom; "1" is a lit block.
 */
const FONT: Record<string, string[]> = {
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "10000", "11110", "00001", "00001", "11110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00010", "00100", "00000", "00100"],
};

const CHAR_W = 5;
const CHAR_H = 7;
const GAP = 1;
const SPACE_W = 3;

/**
 * Turns a short message into a normalized point cloud (roughly -1..1 on the
 * longer axis) that a firework shell can bloom into.
 */
export function makeTextShape(text: string): TextPoint[] {
  const clean = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();
  const cells: Array<{ x: number; y: number }> = [];
  let cursor = 0;

  for (const ch of clean) {
    if (ch === " ") {
      cursor += SPACE_W;
      continue;
    }
    const pattern = FONT[ch] ?? FONT["?"];
    for (let row = 0; row < CHAR_H; row++) {
      for (let col = 0; col < CHAR_W; col++) {
        if (pattern[row][col] === "1") {
          cells.push({ x: cursor + col, y: CHAR_H - 1 - row });
        }
      }
    }
    cursor += CHAR_W + GAP;
  }

  if (cells.length === 0) return [];

  const totalW = Math.max(1, cursor - GAP);
  const totalH = CHAR_H;
  const unit = 2 / Math.max(totalW, totalH);
  const density = clean.length > 8 ? 4 : 7;
  const rng = makeRng(9137 + clean.length * 131);
  const points: TextPoint[] = [];

  for (const cell of cells) {
    for (let i = 0; i < density; i++) {
      const jx = (rng.next() - 0.5) * 0.92;
      const jy = (rng.next() - 0.5) * 0.92;
      points.push({
        x: (cell.x - totalW / 2 + 0.5 + jx) * unit,
        y: (cell.y - totalH / 2 + 0.5 + jy) * unit,
      });
    }
  }

  return points;
}
