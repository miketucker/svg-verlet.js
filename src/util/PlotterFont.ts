/**
 * A single-stroke vector alphabet in the spirit of old pen plotters.
 * Glyphs sit on a grid 6 units tall; each stroke is a run of "x,y" vertices
 * that the pen draws without lifting.
 */
export interface Glyph {
  width: number;
  strokes: [number, number][][];
}

const DEFINITIONS: Record<string, [number, string[]]> = {
  A: [4, ["0,6 2,0 4,6", "0.67,4 3.33,4"]],
  B: [4, ["0,3 0,0 3,0 3.7,0.7 3.7,2.3 3,3 0,3 0,6 3,6 4,5 4,4 3,3"]],
  C: [4, ["4,1 3,0 1,0 0,1 0,5 1,6 3,6 4,5"]],
  D: [4, ["0,0 0,6 2.5,6 4,4.5 4,1.5 2.5,0 0,0"]],
  E: [4, ["4,0 0,0 0,6 4,6", "0,3 3,3"]],
  F: [4, ["4,0 0,0 0,6", "0,3 3,3"]],
  G: [4, ["4,1 3,0 1,0 0,1 0,5 1,6 3,6 4,5 4,3.5 2.2,3.5"]],
  H: [4, ["0,0 0,6", "4,0 4,6", "0,3 4,3"]],
  I: [1, ["0.5,0 0.5,6"]],
  J: [4, ["4,0 4,5 3,6 1,6 0,5"]],
  K: [4, ["0,0 0,6", "4,0 0,4", "1.33,2.67 4,6"]],
  L: [4, ["0,0 0,6 4,6"]],
  M: [5, ["0,6 0,0 2.5,4 5,0 5,6"]],
  N: [4, ["0,6 0,0 4,6 4,0"]],
  O: [4, ["1.2,0 2.8,0 4,1.2 4,4.8 2.8,6 1.2,6 0,4.8 0,1.2 1.2,0"]],
  P: [4, ["0,6 0,0 3,0 4,1 4,2 3,3 0,3"]],
  Q: [4, ["1.2,0 2.8,0 4,1.2 4,4.8 2.8,6 1.2,6 0,4.8 0,1.2 1.2,0", "2.4,4.4 4.3,6.5"]],
  R: [4, ["0,6 0,0 3,0 4,1 4,2 3,3 0,3", "2,3 4,6"]],
  S: [4, ["4,1 3,0 1,0 0,1 0,2 1,3 3,3 4,4 4,5 3,6 1,6 0,5"]],
  T: [4, ["0,0 4,0", "2,0 2,6"]],
  U: [4, ["0,0 0,4.6 1.2,6 2.8,6 4,4.6 4,0"]],
  V: [4, ["0,0 2,6 4,0"]],
  W: [5, ["0,0 1.25,6 2.5,2 3.75,6 5,0"]],
  X: [4, ["0,0 4,6", "4,0 0,6"]],
  Y: [4, ["0,0 2,3 4,0", "2,3 2,6"]],
  Z: [4, ["0,0 4,0 0,6 4,6"]],
  "0": [4, ["1,0 3,0 4,1 4,5 3,6 1,6 0,5 0,1 1,0", "4,1 0,5"]],
  "1": [3, ["0.5,1 1.5,0 1.5,6", "0.5,6 2.5,6"]],
  "2": [4, ["0,1 1,0 3,0 4,1 4,2 0,6 4,6"]],
  "3": [4, ["0,1 1,0 3,0 4,1 4,2 3,3 4,4 4,5 3,6 1,6 0,5", "1.5,3 3,3"]],
  "4": [4, ["3,6 3,0 0,4 4,4"]],
  "5": [4, ["4,0 0,0 0,3 3,3 4,4 4,5 3,6 0,6"]],
  "6": [4, ["4,1 3,0 1,0 0,1 0,5 1,6 3,6 4,5 4,4 3,3 0,3"]],
  "7": [4, ["0,0 4,0 1.5,6"]],
  "8": [4, ["1,3 0,2 0,1 1,0 3,0 4,1 4,2 3,3 1,3 0,4 0,5 1,6 3,6 4,5 4,4 3,3"]],
  "9": [4, ["4,3 1,3 0,2 0,1 1,0 3,0 4,1 4,5 3,6 1,6 0,5"]],
  ".": [1, ["0.5,5.5 0.5,6"]],
  ",": [1, ["0.5,5.3 0,6.6"]],
  "!": [1, ["0.5,0 0.5,4", "0.5,5.5 0.5,6"]],
  "?": [4, ["0,1 1,0 3,0 4,1 4,2 2,3.5 2,4.3", "2,5.5 2,6"]],
  "-": [3, ["0,3 3,3"]],
  "+": [4, ["0,3 4,3", "2,1 2,5"]],
  "'": [1, ["0.5,0 0.5,1.5"]],
  ":": [1, ["0.5,1.5 0.5,2", "0.5,5.5 0.5,6"]],
  "/": [3, ["0,6 3,0"]],
};

const parse = (stroke: string) =>
  stroke.trim().split(/\s+/).map(pair => pair.split(",").map(Number) as [number, number]);

export class PlotterFont {
  static height = 6;
  static spaceWidth = 3;

  static glyph(character: string): Glyph | null {
    const definition = DEFINITIONS[character.toUpperCase()];
    if (!definition) return null;
    return { width: definition[0], strokes: definition[1].map(parse) };
  }

  /** The font's own corners, cut at 45 degrees, count as this much roundness. */
  static baseRoundness = 0.2;

  /**
   * A restyled copy of a glyph.
   * width stretches it sideways (1 is as drawn). roundness runs from 0 (square corners) through
   * baseRoundness (the cut corners as drawn) to 1 (every corner curved as far as it can go).
   */
  static styled(glyph: Glyph, { width = 1, roundness = PlotterFont.baseRoundness } = {}): Glyph {
    let strokes = glyph.strokes.map(stroke => stroke.map(([x, y]) => [x * width, y] as [number, number]));
    const base = PlotterFont.baseRoundness;
    if (roundness < base) {
      strokes = strokes.map(stroke => PlotterFont.sharpen(stroke, (base - roundness) / base, Math.max(1, width)));
    } else if (roundness > base) {
      const shared = PlotterFont.sharedVertices(strokes);
      strokes = strokes.map(stroke => PlotterFont.round(stroke, (roundness - base) / (1 - base), shared));
    }
    return { width: glyph.width * width, strokes };
  }

  // Junctions: vertices the pen passes through more than once, in one stroke or several
  // (the middle of a B). Rounding them would pull the meeting lines apart.
  private static sharedVertices(strokes: [number, number][][]) {
    const key = ([x, y]: [number, number]) => x.toFixed(3) + "," + y.toFixed(3);
    const visits = new Map<string, number>();
    for (const stroke of strokes) {
      // A closed stroke repeats its first vertex at the end; that is one visit, not two.
      const vertices = PlotterFont.closed(stroke) ? stroke.slice(0, -1) : stroke;
      for (const vertex of vertices) visits.set(key(vertex), (visits.get(key(vertex)) ?? 0) + 1);
    }
    return (vertex: [number, number]) => (visits.get(key(vertex)) ?? 0) > 1;
  }

  private static closed(stroke: [number, number][]) {
    const first = stroke[0];
    const last = stroke[stroke.length - 1];
    return stroke.length > 3 && Math.hypot(first[0] - last[0], first[1] - last[1]) < 1e-6;
  }

  /**
   * Grows the font's short 45-degree corner cuts back toward the square corner they replace.
   * amount 1 closes them completely.
   */
  private static sharpen(stroke: [number, number][], amount: number, scale: number) {
    const closed = PlotterFont.closed(stroke);
    const points = closed ? stroke.slice(0, -1) : stroke.slice();
    const count = points.length;
    const result = points.map(point => [...point] as [number, number]);
    const axis = (a: [number, number], b: [number, number]) => Math.abs(a[0] - b[0]) < 1e-6 || Math.abs(a[1] - b[1]) < 1e-6;
    for (let i = 0; i < count; i++) {
      const j = i + 1;
      if (!closed && (i === 0 || j >= count - 1)) continue;
      const before = points[(i - 1 + count) % count];
      const a = points[i];
      const b = points[j % count];
      const after = points[(j + 1) % count];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      // A corner cut is a short diagonal between two straight horizontal or vertical runs.
      if (axis(a, b) || length > 2.2 * scale || !axis(before, a) || !axis(b, after)) continue;
      const corner = PlotterFont.intersect(before, a, b, after);
      if (!corner) continue;
      const outward = (corner[0] - a[0]) * (a[0] - before[0]) + (corner[1] - a[1]) * (a[1] - before[1]) >= 0;
      if (!outward) continue;
      result[i] = [a[0] + (corner[0] - a[0]) * amount, a[1] + (corner[1] - a[1]) * amount];
      result[j % count] = [b[0] + (corner[0] - b[0]) * amount, b[1] + (corner[1] - b[1]) * amount];
    }
    // Drop the zero-length runs left where a cut closed up completely.
    const cleaned = result.filter((point, i) => {
      const previous = result[(i - 1 + count) % count];
      return i === 0 && !closed ? true : Math.hypot(point[0] - previous[0], point[1] - previous[1]) > 1e-6;
    });
    return closed ? [...cleaned, cleaned[0]] : cleaned;
  }

  /** Longest stretch of a run, in font units, that a corner curve may use up. */
  static maxCurve = 1.8;

  /** Replaces each corner with a curve; amount 1 uses up to half of each run, or maxCurve units. */
  private static round(stroke: [number, number][], amount: number, shared: (vertex: [number, number]) => boolean) {
    const closed = PlotterFont.closed(stroke);
    const points = closed ? stroke.slice(0, -1) : stroke;
    const count = points.length;
    const result: [number, number][] = [];
    for (let i = 0; i < count; i++) {
      const vertex = points[i];
      const isEnd = !closed && (i === 0 || i === count - 1);
      if (isEnd || shared(vertex)) {
        result.push(vertex);
        continue;
      }
      const before = points[(i - 1 + count) % count];
      const after = points[(i + 1) % count];
      const lengthBefore = Math.hypot(before[0] - vertex[0], before[1] - vertex[1]);
      const lengthAfter = Math.hypot(after[0] - vertex[0], after[1] - vertex[1]);
      // Equal distances on both sides keep the curve symmetric about the corner.
      const distance = amount * Math.min(lengthBefore / 2, lengthAfter / 2, PlotterFont.maxCurve);
      if (!distance) {
        result.push(vertex);
        continue;
      }
      const start: [number, number] = [
        vertex[0] + (before[0] - vertex[0]) * distance / lengthBefore,
        vertex[1] + (before[1] - vertex[1]) * distance / lengthBefore,
      ];
      const end: [number, number] = [
        vertex[0] + (after[0] - vertex[0]) * distance / lengthAfter,
        vertex[1] + (after[1] - vertex[1]) * distance / lengthAfter,
      ];
      // A quadratic curve through the corner, drawn as a few short pen strokes.
      const steps = 4;
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const u = 1 - t;
        result.push([
          u * u * start[0] + 2 * u * t * vertex[0] + t * t * end[0],
          u * u * start[1] + 2 * u * t * vertex[1] + t * t * end[1],
        ]);
      }
    }
    const deduped = result.filter((point, i) => i === 0 || Math.hypot(point[0] - result[i - 1][0], point[1] - result[i - 1][1]) > 1e-6);
    return closed ? [...deduped, deduped[0]] : deduped;
  }

  /** Where the line through p1 and p2 meets the line through p3 and p4. */
  private static intersect(p1: [number, number], p2: [number, number], p3: [number, number], p4: [number, number]): [number, number] | null {
    const d = (p1[0] - p2[0]) * (p3[1] - p4[1]) - (p1[1] - p2[1]) * (p3[0] - p4[0]);
    if (Math.abs(d) < 1e-9) return null;
    const a = p1[0] * p2[1] - p1[1] * p2[0];
    const b = p3[0] * p4[1] - p3[1] * p4[0];
    return [(a * (p3[0] - p4[0]) - (p1[0] - p2[0]) * b) / d, (a * (p3[1] - p4[1]) - (p1[1] - p2[1]) * b) / d];
  }

  /**
   * The glyph as separate line segments. Where a stroke ends on the middle of another
   * (the bar of an E), that segment is split there so the two share a point and move together.
   * Segments longer than maxLength units are cut into equal pieces.
   */
  static segments(glyph: Glyph, maxLength = Infinity) {
    const vertices = glyph.strokes.flat();
    const segments: [number, number, number, number][] = [];
    for (const stroke of glyph.strokes) {
      for (let i = 1; i < stroke.length; i++) {
        const [ax, ay] = stroke[i - 1];
        const [bx, by] = stroke[i];
        const dx = bx - ax;
        const dy = by - ay;
        const lengthSquared = dx * dx + dy * dy;
        if (!lengthSquared) continue;

        const stops = [0, 1];
        for (const [vx, vy] of vertices) {
          const t = ((vx - ax) * dx + (vy - ay) * dy) / lengthSquared;
          if (t <= 0.001 || t >= 0.999) continue;
          const distance = Math.hypot(ax + dx * t - vx, ay + dy * t - vy);
          if (distance < 0.01) stops.push(t);
        }
        stops.sort((a, b) => a - b);

        for (let s = 1; s < stops.length; s++) {
          const from = stops[s - 1];
          const to = stops[s];
          if (to - from < 1e-6) continue;
          const pieces = Math.max(1, Math.ceil(Math.sqrt(lengthSquared) * (to - from) / maxLength));
          for (let p = 0; p < pieces; p++) {
            const t1 = from + (to - from) * p / pieces;
            const t2 = from + (to - from) * (p + 1) / pieces;
            // Reuse the exact vertex at junctions so both strokes land on the same point.
            const start = p === 0 ? PlotterFont.at(stroke, i, from, ax, ay, dx, dy) : [ax + dx * t1, ay + dy * t1];
            const end = p === pieces - 1 ? PlotterFont.at(stroke, i, to, ax, ay, dx, dy) : [ax + dx * t2, ay + dy * t2];
            segments.push([start[0], start[1], end[0], end[1]]);
          }
        }
      }
    }
    return segments;
  }

  private static at(stroke: [number, number][], i: number, t: number, ax: number, ay: number, dx: number, dy: number) {
    if (t === 0) return stroke[i - 1];
    if (t === 1) return stroke[i];
    return [ax + dx * t, ay + dy * t];
  }
}
