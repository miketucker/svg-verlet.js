import { SoftBodyCollide } from "../plugins/SoftBodyCollide";
import { Scene, type SceneOptions } from "../svg/Scene";
import { PlotterFont } from "../util/PlotterFont";
import { Point } from "../verlet/Point";
import { Shape } from "../verlet/Shape";
import { Stick } from "../verlet/Stick";

export interface JellyTextOptions {
  text?: string;
  /** SVG units per font unit; letters are 6 font units tall. */
  unit?: number;
  /** Width of each extruded stroke, in SVG units. */
  thickness?: number;
  /** 0 to 1: rounds the corners, end caps and outline, from crisp to balloon-like. */
  bubbliness?: number;
  /** Extra space between letters, in SVG units. */
  tracking?: number;
  /** Fill colours, used in turn for each letter. */
  colors?: string[];
  /** Space below the letters for them to fall into, in SVG units. */
  drop?: number;
  /** When above 0: a square artboard this many SVG units across, with the letters centred in it (drop is not used). */
  size?: number;
}

type XY = [number, number];

/** One extruded pen stroke: a ladder of points down its left and right edges, and caps on open ends. */
interface Band {
  left: Point[];
  right: Point[];
  closed: boolean;
  startCap: Point | null;
  endCap: Point | null;
  element: SVGPathElement;
}

interface Letter {
  points: Point[];
  bands: Band[];
  /** Small polygons covering the letter, for collisions with other letters. */
  pieces: Piece[];
  /** Pulls the letter back toward its drawn shape (solved once a frame, so it stays soft). */
  shape: Shape;
  /** Small overlapping groups along each band, each held to its own best-fit rotation: a rotation is never a mirror image, so folds are pushed back out. */
  clusters: Shape[];
  /** Triangles over every cell, with their rest area, kept from flipping inside out. */
  triangles: Triangle[];
}

/** Three points and their signed area at rest (twice the area, as the cross product gives it). */
interface Triangle {
  a: Point;
  b: Point;
  c: Point;
  rest: number;
}

/** A cell of a band: its outline, and which of its edges are on the outside of the stroke. */
interface Piece {
  outline: Point[];
  outer: [Point, Point][];
}

const SVG_NS = "http://www.w3.org/2000/svg";
const DEFAULTS: Required<JellyTextOptions> = {
  text: "JELLY",
  unit: 22,
  thickness: 28,
  bubbliness: 0.5,
  tracking: 10,
  colors: ["#ff5d73", "#ffb84d", "#5ee6a8", "#4dc3ff", "#b48cff"],
  drop: 140,
  size: 0,
};

/**
 * Jelly lettering: each letter of PlotterFont is extruded into bands as thick as the thickness
 * option, built from points and sticks, and pulled back toward its own shape every frame
 * (shape matching), so it wobbles and squashes but keeps its form. Letters collide with each other.
 */
export class JellyTextScene extends Scene {
  jelly: Required<JellyTextOptions>;
  letters: Letter[] = [];
  /** How strongly each letter returns to its shape each frame, 0 to 1. */
  firmness = 0.3;
  /** 0 to 1: how much a tipped letter rights itself. 0 lets letters topple; 1 keeps them upright. */
  upright = 0.5;
  /** 0 to 1: how firmly each short stretch of a band holds its own shape, which keeps the shell from folding. */
  shell = 0.5;
  /** A triangle squashed below this share of its rest area is pushed back open, so it never turns inside out. */
  static minArea = 0.3;
  /** Height of the floor, in SVG units, for a Bounds plugin. */
  floorY = 0;

  constructor(options: SceneOptions & JellyTextOptions = {}) {
    super({ constraintIterations: 4, friction: 0.995, ...options });
    this.jelly = { ...DEFAULTS, ...options };
  }

  override onLoaded() {
    const svg = this.container.find("svg")[0] as SVGSVGElement | undefined;
    if (!svg || this.isUnloaded) return;
    this.svg = svg;
    this.build(svg);
    super.onLoaded();
  }

  build(svg: SVGSVGElement) {
    const { text, unit, thickness, bubbliness, tracking, colors, drop, size } = this.jelly;
    const roundness = Math.min(1, PlotterFont.baseRoundness + bubbliness * (1 - PlotterFont.baseRoundness));
    const glyphs = [...text].map(character => {
      const glyph = PlotterFont.glyph(character);
      return glyph ? PlotterFont.styled(glyph, { roundness }) : null;
    });
    const space = PlotterFont.spaceWidth * unit;
    const advance = (glyph: (typeof glyphs)[number]) => (glyph ? glyph.width * unit + thickness : space) + tracking;
    const textWidth = glyphs.reduce((sum, glyph) => sum + advance(glyph), 0) - tracking;
    const margin = 80 + thickness;
    const letterHeight = PlotterFont.height * unit;
    const width = size > 0 ? size : Math.max(400, textWidth + margin * 2);
    const top = size > 0 ? (size - letterHeight) / 2 : 40 + thickness;
    this.floorY = size > 0 ? size : top + letterHeight + thickness / 2 + drop;
    this.setSize(width, size > 0 ? size : this.floorY + 20);

    const group = document.createElementNS(SVG_NS, "g");
    group.id = "Jelly";
    svg.append(group);

    let x = (width - textWidth) / 2 + thickness / 2;
    let colorIndex = 0;
    for (const glyph of glyphs) {
      if (glyph) {
        const color = colors[colorIndex++ % colors.length];
        const letterGroup = document.createElementNS(SVG_NS, "g");
        letterGroup.setAttribute("class", "letter");
        letterGroup.setAttribute("fill", color);
        letterGroup.setAttribute("stroke", color);
        group.append(letterGroup);
        const strokes = glyph.strokes.map(stroke => stroke.map(([gx, gy]) => [x + gx * unit, top + gy * unit] as XY));
        this.letters.push(this.extrude(strokes, letterGroup));
      }
      x += advance(glyph);
    }
  }

  /** Builds one letter's points, sticks and outline paths from its pen strokes. */
  extrude(strokes: XY[][], parent: Element): Letter {
    const { thickness, bubbliness } = this.jelly;
    const half = thickness / 2;
    const step = Math.max(5, thickness * 0.45);
    const letter: Letter = { points: [], bands: [], pieces: [], shape: new Shape([]), clusters: [], triangles: [] };
    const cross = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    const add = (x: number, y: number) => {
      const point = new Point(x, y);
      this.points.push(point);
      letter.points.push(point);
      return point;
    };
    const join = (a: Point, b: Point, stiffness = 1) => {
      const stick = new Stick(a, b);
      stick.stiffness = stiffness;
      this.sticks.push(stick);
    };

    for (const stroke of strokes) {
      const closed = stroke.length > 3 && Math.hypot(stroke[0][0] - stroke[stroke.length - 1][0], stroke[0][1] - stroke[stroke.length - 1][1]) < 1e-6;
      // Resample: every vertex stays, and long segments are split to about one step each.
      const samples: XY[] = [];
      for (let i = 0; i < stroke.length - 1; i++) {
        const [ax, ay] = stroke[i];
        const [bx, by] = stroke[i + 1];
        const pieces = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / step));
        for (let j = 0; j < pieces; j++) samples.push([ax + (bx - ax) * j / pieces, ay + (by - ay) * j / pieces]);
      }
      if (!closed) samples.push(stroke[stroke.length - 1]);
      const count = samples.length;
      if (count < 2) continue;

      const direction = (from: XY, to: XY): XY => {
        const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
        return [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
      };
      const left: Point[] = [];
      const right: Point[] = [];
      samples.forEach((sample, i) => {
        const previous = i > 0 ? samples[i - 1] : closed ? samples[count - 1] : null;
        const next = i < count - 1 ? samples[i + 1] : closed ? samples[0] : null;
        const into = previous ? direction(previous, sample) : direction(sample, next as XY);
        const out = next ? direction(sample, next) : into;
        // Mitre the corner: offset along the averaged normal, lengthened (up to double) to keep the width.
        let nx = -(into[1] + out[1]);
        let ny = into[0] + out[0];
        const length = Math.hypot(nx, ny) || 1;
        nx /= length;
        ny /= length;
        const mitre = Math.min(2, 1 / Math.max(0.5, nx * -into[1] + ny * into[0]));
        left.push(add(sample[0] + nx * half * mitre, sample[1] + ny * half * mitre));
        right.push(add(sample[0] - nx * half * mitre, sample[1] - ny * half * mitre));
      });

      // The ladder: both edges, the rungs, and both diagonals of each cell, so it resists shearing.
      const cells = closed ? count : count - 1;
      for (let i = 0; i < count; i++) join(left[i], right[i]);
      for (let i = 0; i < cells; i++) {
        const j = (i + 1) % count;
        join(left[i], left[j]);
        join(right[i], right[j]);
        join(left[i], right[j]);
        join(right[i], left[j]);
      }
      // Braces that skip a cell, so wide, short cells cannot fold flat or flip inside out.
      for (let i = 0; i < (closed ? count : count - 2); i++) {
        const k = (i + 2) % count;
        join(left[i], left[k], 0.5);
        join(right[i], right[k], 0.5);
        join(left[i], right[k], 0.5);
        join(right[i], left[k], 0.5);
      }

      // Rounded ends: a tip point beyond each open end, further out the bubblier the letter.
      const cap = (end: number, inward: number) => {
        if (closed || bubbliness < 0.05) return null;
        const cx = (left[end].x + right[end].x) / 2;
        const cy = (left[end].y + right[end].y) / 2;
        const [dx, dy] = direction(samples[inward], samples[end]);
        const tip = add(cx + dx * half * bubbliness, cy + dy * half * bubbliness);
        for (const point of [left[end], right[end], left[inward], right[inward]]) join(tip, point);
        letter.pieces.push({ outline: [left[end], tip, right[end]], outer: [[left[end], tip], [tip, right[end]]] });
        return tip;
      };
      const startCap = cap(0, 1);
      const endCap = cap(count - 1, count - 2);

      for (let i = 0; i < cells; i++) {
        const j = (i + 1) % count;
        letter.pieces.push({ outline: [left[i], left[j], right[j], right[i]], outer: [[left[i], left[j]], [right[j], right[i]]] });
        // Both ways of splitting the cell, so no corner is left out.
        for (const [a, b, c] of [[left[i], left[j], right[j]], [left[i], right[j], right[i]], [left[i], left[j], right[i]], [left[j], right[j], right[i]]]) {
          const rest = cross(a, b, c);
          // Slivers, where a tight bend squeezes the inner edge, have no clear inside or outside to keep.
          if (Math.abs(rest) > step * thickness * 0.2) letter.triangles.push({ a, b, c, rest });
        }
      }
      // Clusters of three cells, starting every cell so they overlap; an end cluster takes its cap too.
      const rungs = (from: number, to: number) => {
        const points: Point[] = [];
        for (let i = from; i <= to; i++) points.push(left[(i + count) % count], right[(i + count) % count]);
        return points;
      };
      if (count <= 4 && !closed) letter.clusters.push(new Shape([...rungs(0, count - 1), ...[startCap, endCap].filter((p): p is Point => !!p)]));
      else {
        const starts = closed ? count : count - 3;
        for (let i = 0; i < starts; i++) {
          const points = rungs(i, i + 3);
          if (!closed && i === 0 && startCap) points.push(startCap);
          if (!closed && i === starts - 1 && endCap) points.push(endCap);
          letter.clusters.push(new Shape(points));
        }
      }

      const element = document.createElementNS(SVG_NS, "path");
      if (closed) element.setAttribute("fill-rule", "evenodd");
      parent.append(element);
      letter.bands.push({ left, right, closed, startCap, endCap, element });
    }

    // Weld the strokes together where they meet, so the letter is one piece.
    const reach = thickness * 0.75;
    const bandOf = new Map<Point, number>();
    letter.bands.forEach((band, b) => [...band.left, ...band.right].forEach(point => bandOf.set(point, b)));
    const edge = [...bandOf.keys()];
    for (let i = 0; i < edge.length; i++) {
      for (let j = i + 1; j < edge.length; j++) {
        if (bandOf.get(edge[i]) === bandOf.get(edge[j])) continue;
        if (Math.hypot(edge[i].x - edge[j].x, edge[i].y - edge[j].y) < reach) join(edge[i], edge[j], 0.5);
      }
    }

    letter.shape = new Shape(letter.points);
    return letter;
  }

  override onInit() {
    super.onInit();
    // Runs before the page's plugins, so floors and walls get the last word.
    this.plugins.unshift({
      init: () => {},
      update: () => {},
      unload: () => {},
      afterConstraints: () => {
        for (const letter of this.letters) this.holdShape(letter);
        this.collide();
      },
    });
    // And after the page's plugins, so a wall or a collision that folds a cell is undone before drawing.
    this.plugins.push({
      init: () => {},
      update: () => {},
      unload: () => {},
      afterConstraints: () => {
        for (const letter of this.letters) JellyTextScene.unfold(letter.triangles);
      },
    });
    this.draw();
  }

  /** Pulls a letter's points toward its rest shape, moved and turned to fit where it is now. */
  holdShape(letter: Letter) {
    letter.shape.stiffness = this.firmness;
    letter.shape.upright = this.upright;
    letter.shape.solve();
    for (const cluster of letter.clusters) {
      cluster.stiffness = this.shell;
      cluster.solve();
    }
    JellyTextScene.unfold(letter.triangles);
  }

  /**
   * Opens any triangle squashed below minArea of its rest area, or turned inside out, by moving its
   * corners straight along the area's gradient until it is back at that size.
   */
  static unfold(triangles: Triangle[]) {
    for (const { a, b, c, rest } of triangles) {
      const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      const target = rest * JellyTextScene.minArea;
      // Same sign as rest and at least the target size: nothing to do.
      if (rest > 0 ? area >= target : area <= target) continue;
      const wa = a.locked || a.down ? 0 : 1;
      const wb = b.locked || b.down ? 0 : 1;
      const wc = c.locked || c.down ? 0 : 1;
      // Gradient of the doubled area with respect to each corner.
      const gax = b.y - c.y, gay = c.x - b.x;
      const gbx = c.y - a.y, gby = a.x - c.x;
      const gcx = a.y - b.y, gcy = b.x - a.x;
      const sum = wa * (gax * gax + gay * gay) + wb * (gbx * gbx + gby * gby) + wc * (gcx * gcx + gcy * gcy);
      if (sum < 1e-9) continue;
      const lambda = (target - area) / sum;
      a.x += lambda * wa * gax; a.y += lambda * wa * gay;
      b.x += lambda * wb * gbx; b.y += lambda * wb * gby;
      c.x += lambda * wc * gcx; c.y += lambda * wc * gcy;
    }
  }

  /** Pushes any point of one letter that is inside another letter back out. */
  collide() {
    const boxes = this.letters.map(letter => SoftBodyCollide.boundingBox(letter.points));
    for (let i = 0; i < this.letters.length; i++) {
      for (let j = 0; j < this.letters.length; j++) {
        if (i === j || !SoftBodyCollide.overlaps(boxes[i], boxes[j])) continue;
        for (const piece of this.letters[j].pieces) {
          const box = SoftBodyCollide.boundingBox(piece.outline);
          if (!SoftBodyCollide.overlaps(box, boxes[i])) continue;
          for (const point of this.letters[i].points) {
            if (point.x < box.left || point.x > box.right || point.y < box.top || point.y > box.bottom) continue;
            if (SoftBodyCollide.contains(piece.outline, point.x, point.y)) JellyTextScene.pushOut(point, piece.outer);
          }
        }
      }
    }
  }

  override update() {
    super.update();
    this.draw();
  }

  /** Redraws each band's outline: one edge out, around the end, the other edge back. */
  draw() {
    const smooth = this.jelly.bubbliness > 0.05;
    const f = (value: number) => Math.round(value * 10) / 10;
    // Through a run of points; when smooth, each point becomes the control of a curve between midpoints.
    const run = (points: Point[], start: boolean, closed = false) => {
      if (!smooth) return points.map((p, i) => (i || !start ? "L" : "M") + f(p.x) + " " + f(p.y)).join("");
      let d = "";
      const n = points.length;
      const mid = (a: Point, b: Point) => f((a.x + b.x) / 2) + " " + f((a.y + b.y) / 2);
      if (closed) {
        d += "M" + mid(points[n - 1], points[0]);
        for (let i = 0; i < n; i++) d += "Q" + f(points[i].x) + " " + f(points[i].y) + " " + mid(points[i], points[(i + 1) % n]);
        return d;
      }
      d += (start ? "M" : "L") + f(points[0].x) + " " + f(points[0].y);
      for (let i = 1; i < n - 1; i++) d += "Q" + f(points[i].x) + " " + f(points[i].y) + " " + mid(points[i], points[i + 1]);
      return d + "L" + f(points[n - 1].x) + " " + f(points[n - 1].y);
    };
    // Around an end: two curves through the tip, with controls at the corners of a square cap.
    // inFrom and inTo are the rung before the end, to tell which way is outward.
    const around = (from: Point, tip: Point | null, to: Point, inFrom: Point, inTo: Point) => {
      const cx = (from.x + to.x) / 2;
      const cy = (from.y + to.y) / 2;
      const ox = tip ? tip.x - cx : 0;
      const oy = tip ? tip.y - cy : 0;
      // A tip squashed back inside the stroke (against the floor, say) would fold the outline: go straight.
      const outX = cx - (inFrom.x + inTo.x) / 2;
      const outY = cy - (inFrom.y + inTo.y) / 2;
      if (!tip || ox * outX + oy * outY <= 0) return "L" + f(to.x) + " " + f(to.y);
      return "Q" + f(from.x + ox) + " " + f(from.y + oy) + " " + f(tip.x) + " " + f(tip.y) +
        "Q" + f(to.x + ox) + " " + f(to.y + oy) + " " + f(to.x) + " " + f(to.y);
    };
    for (const letter of this.letters) {
      for (const band of letter.bands) {
        const { left, right } = band;
        let d: string;
        if (band.closed) {
          d = run(left, true, true) + "Z" + run(right, true, true) + "Z";
        } else {
          const back = [...right].reverse();
          const n = left.length;
          d = run(left, true) + around(left[n - 1], band.endCap, right[n - 1], left[n - 2], right[n - 2]) +
            run(back, false).replace(/^L[^LQ]*/, "") + around(right[0], band.startCap, left[0], right[1], left[1]) + "Z";
        }
        band.element.setAttribute("d", d);
      }
    }
  }

  /**
   * Moves a point out through the nearest outside edge of a stroke (never across the stroke's
   * inner seams), and that edge back the other way, sharing the correction.
   */
  static pushOut(point: Point, edges: [Point, Point][]) {
    let best: { a: Point; b: Point; t: number; x: number; y: number; distance: number } | null = null;
    for (const [a, b] of edges) {
      const ex = b.x - a.x;
      const ey = b.y - a.y;
      const t = Math.max(0, Math.min(1, ((point.x - a.x) * ex + (point.y - a.y) * ey) / (ex * ex + ey * ey || 1)));
      const x = a.x + ex * t;
      const y = a.y + ey * t;
      const distance = (point.x - x) ** 2 + (point.y - y) ** 2;
      if (!best || distance < best.distance) best = { a, b, t, x, y, distance };
    }
    if (!best) return;
    const dx = best.x - point.x;
    const dy = best.y - point.y;
    point.x += dx * 0.6;
    point.y += dy * 0.6;
    for (const [edgePoint, share] of [[best.a, 1 - best.t], [best.b, best.t]] as const) {
      edgePoint.x -= dx * 0.4 * share;
      edgePoint.y -= dy * 0.4 * share;
    }
  }

  static centre(points: Point[]): XY {
    let x = 0;
    let y = 0;
    for (const point of points) {
      x += point.x;
      y += point.y;
    }
    return [x / (points.length || 1), y / (points.length || 1)];
  }
}
