import { Scene, type SceneOptions } from "../svg/Scene";
import { Point } from "../verlet/Point";
import { Shape } from "../verlet/Shape";
import { Stick } from "../verlet/Stick";

export interface GrassOptions {
  /** How many strands. */
  count?: number;
  /** How many of them are dandelions. */
  dandelions?: number;
  /** Shortest and tallest strand, in SVG units. */
  minHeight?: number;
  maxHeight?: number;
  /** Width of the meadow, in SVG units. */
  width?: number;
  /** Seed for the layout, so a reset grows the same meadow. */
  seed?: number;
  /** Strand colours, from the back of the meadow to the front. */
  colors?: string[];
}

/** One strand: a single stroke of 3 to 5 sticks from a pinned root, each joint springing back to its drawn bend. */
export interface Strand {
  points: Point[];
  /** The drawn pose, which the joints spring back toward. */
  shape: Shape;
  /** Angle of each segment as drawn (index 1 is the segment from the root), in radians. */
  angles: number[];
  element: SVGPathElement;
  /** The seed head at the tip, for a dandelion. */
  head: SVGGElement | null;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const DEFAULTS: Required<GrassOptions> = {
  count: 100,
  dandelions: 7,
  minHeight: 110,
  maxHeight: 360,
  width: 1100,
  seed: 1,
  colors: ["#2f5d3a", "#3f7a45", "#5c9a4c", "#86b85a", "#b4d46e"],
};

/** A small seeded random generator (mulberry32), so a meadow can be grown again exactly. */
function random(seed: number) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A meadow of single-stroke grass. Each strand is a short chain of sticks from a pinned root,
 * springing back to its drawn curve by shape matching, so wind bends it and it sways back.
 * Some strands are dandelions, with a ring of seeds that follows the tip.
 * Moving the pointer through the grass brushes it aside.
 */
export class GrassScene extends Scene {
  grass: Required<GrassOptions>;
  strands: Strand[] = [];
  /** 0 to 1: how strongly a strand springs back to its pose each frame. */
  spring = 0.12;
  /** 0 to 1: how much of the spring-back is damped. 0 lets strands swing past upright; 1 eases them back without overshoot. */
  settle = 0.3;
  /** Furthest any joint can bend away from its drawn angle, in radians, so no strand folds over. */
  maxBend = 0.7;
  /** How hard the pointer brushes the grass aside. */
  brush = 0.5;
  /** Reach of the pointer's brush, in SVG units. */
  brushRadius = 70;
  /** Ground line, in SVG units. */
  groundY = 0;
  private pointer: { x: number; y: number; dx: number; dy: number } | null = null;

  constructor(options: SceneOptions & GrassOptions = {}) {
    super({ constraintIterations: 4, friction: 0.97, ...options });
    this.grass = { ...DEFAULTS, ...options };
  }

  override onLoaded() {
    const svg = this.container.find("svg")[0] as SVGSVGElement | undefined;
    if (!svg || this.isUnloaded) return;
    this.svg = svg;
    this.build(svg);
    super.onLoaded();
  }

  build(svg: SVGSVGElement) {
    const { count, dandelions, minHeight, maxHeight, width, seed, colors } = this.grass;
    const rand = random(seed);
    const height = maxHeight + 80;
    this.groundY = height - 20;
    this.setSize(width, height);

    const group = document.createElementNS(SVG_NS, "g");
    group.id = "Grass";
    svg.append(group);

    // Plan every strand first: evenly spaced roots on the ground line, with a random height.
    const plan = Array.from({ length: count }, (_, i) => {
      const depth = rand();
      const across = (i + 0.5) / count;
      // The meadow trails off toward both ends: full height in the middle, easing down over the outer quarter.
      const edge = Math.min(1, Math.min(across, 1 - across) / 0.25);
      const envelope = 0.12 + 0.88 * edge * edge * (3 - 2 * edge);
      const tall = Math.pow(rand(), 0.8);
      const length = Math.max(20, (minHeight + (maxHeight - minHeight) * tall * (0.75 + depth * 0.25)) * envelope);
      return { i, depth, x: 40 + across * (width - 80), length, segments: 3 + Math.floor(rand() * 3) };
    });
    // Seed heads go on the longest strands only.
    const heads = new Set(
      [...plan].sort((a, b) => b.length - a.length).slice(0, Math.min(dandelions, count)).map(strand => strand.i),
    );

    // Strands are made back to front, so nearer, brighter strands are drawn over farther ones.
    plan.sort((a, b) => a.depth - b.depth);
    for (const { i, depth, x, length, segments } of plan) {
      const isHead = heads.has(i);
      const y = this.groundY;
      const points: Point[] = [];
      for (let s = 0; s <= segments; s++) {
        // Straight up from the root.
        const point = new Point(x, y - (length * s) / segments, s === 0);
        this.points.push(point);
        points.push(point);
        if (s > 0) this.sticks.push(new Stick(points[s - 1], point));
      }

      const element = document.createElementNS(SVG_NS, "path");
      const color = isHead ? "#8fae6a" : colors[Math.min(colors.length - 1, Math.floor(depth * colors.length))];
      element.setAttribute("class", isHead ? "strand stem" : "strand");
      element.setAttribute("stroke", color);
      element.setAttribute("stroke-width", String(Math.round((1.2 + depth * 1.6 + (isHead ? 0.4 : 0)) * 10) / 10));
      group.append(element);

      let head: SVGGElement | null = null;
      if (isHead) {
        head = document.createElementNS(SVG_NS, "g");
        head.setAttribute("class", "head");
        const seeds = 16 + Math.floor(rand() * 6);
        const radius = 13 + rand() * 4;
        for (let k = 0; k < seeds; k++) {
          const a = (k / seeds) * Math.PI * 2 + rand() * 0.2;
          const inner = 3;
          const outer = radius * (0.85 + rand() * 0.15);
          const line = document.createElementNS(SVG_NS, "line");
          line.setAttribute("x1", (Math.cos(a) * inner).toFixed(1));
          line.setAttribute("y1", (Math.sin(a) * inner).toFixed(1));
          line.setAttribute("x2", (Math.cos(a) * outer).toFixed(1));
          line.setAttribute("y2", (Math.sin(a) * outer).toFixed(1));
          head.append(line);
          // A tiny tuft at the end of each seed.
          const tuft = document.createElementNS(SVG_NS, "circle");
          tuft.setAttribute("cx", (Math.cos(a) * outer).toFixed(1));
          tuft.setAttribute("cy", (Math.sin(a) * outer).toFixed(1));
          tuft.setAttribute("r", "1.2");
          head.append(tuft);
        }
        const core = document.createElementNS(SVG_NS, "circle");
        core.setAttribute("class", "core");
        core.setAttribute("r", "3");
        head.append(core);
        group.append(head);
      }
      const angles = points.map((point, s) => (s ? Math.atan2(point.y - points[s - 1].y, point.x - points[s - 1].x) : 0));
      this.strands.push({ points, shape: new Shape(points), angles, element, head });
    }

    const ground = document.createElementNS(SVG_NS, "line");
    ground.setAttribute("class", "ground");
    ground.setAttribute("x1", "-4000");
    ground.setAttribute("x2", String(width + 4000));
    ground.setAttribute("y1", String(this.groundY + 1));
    ground.setAttribute("y2", String(this.groundY + 1));
    svg.append(ground);
  }

  override onInit() {
    super.onInit();
    // Before the page's plugins, so each strand is pulled back to its pose after the sticks are solved.
    this.plugins.unshift({
      init: () => {},
      update: () => this.brushPoints(),
      unload: () => {
        this.svg?.removeEventListener("pointermove", this.onPointer);
        this.svg?.removeEventListener("pointerleave", this.onLeave);
      },
      afterConstraints: () => {
        for (const strand of this.strands) {
          this.bend(strand);
          // Nothing bends below the ground it grows from.
          const groundY = strand.points[0].y;
          for (const point of strand.points) if (point.y > groundY) point.y = point.oldY = groundY;
        }
      },
    });
    // Tips catch more of the wind than stems near the ground, for any plugin that weights points (Wind, Breeze).
    for (const plugin of this.plugins) {
      const gain = (plugin as { gain?: unknown }).gain;
      if (!(gain instanceof Map)) continue;
      // Short strands have less to catch the wind with, so they bend about as far as tall ones rather than flopping over.
      for (const strand of this.strands) {
        const n = strand.points.length - 1;
        const tall = (strand.points[0].y - strand.points[n].y) / this.grass.maxHeight;
        strand.points.forEach((point, i) => gain.set(point, (0.3 + (0.7 * i) / n) * (0.3 + 0.7 * tall)));
      }
    }
    const svg = this.svg;
    svg?.addEventListener("pointermove", this.onPointer);
    svg?.addEventListener("pointerleave", this.onLeave);
    this.draw();
  }

  /**
   * Springs each joint back toward its drawn bend, from the root up. A segment is turned toward
   * the angle it was drawn at relative to the segment below it, so a gust curves the whole strand
   * and no single joint can fold flat. Joints near the root are stiffer than those near the tip.
   */
  bend(strand: Strand) {
    const { points, angles } = strand;
    const n = points.length - 1;
    for (let s = 1; s <= n; s++) {
      const a = points[s - 1];
      const b = points[s];
      const below = s === 1 ? angles[0] : Math.atan2(a.y - points[s - 2].y, a.x - points[s - 2].x);
      const target = s === 1 ? angles[1] : below + (angles[s] - angles[s - 1]);
      const current = Math.atan2(b.y - a.y, b.x - a.x);
      let turn = target - current;
      turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
      const k = this.spring * (1.6 - (s - 1) / Math.max(1, n - 1));
      // Spring toward the drawn bend, but never further from it than maxBend.
      let left = turn * (1 - Math.min(1, k));
      if (Math.abs(left) > this.maxBend) left = Math.sign(left) * this.maxBend;
      const angle = target - left;
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const x = a.x + Math.cos(angle) * length;
      const y = a.y + Math.sin(angle) * length;
      // Part of the move goes into the previous position too, so the spring-back is damped.
      b.oldX += (x - b.x) * this.settle;
      b.oldY += (y - b.y) * this.settle;
      b.x = x;
      b.y = y;
    }
  }

  private onPointer = (event: PointerEvent) => {
    const matrix = this.svg?.getScreenCTM();
    if (!matrix) return;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    const last = this.pointer;
    this.pointer = { x: point.x, y: point.y, dx: last ? point.x - last.x : 0, dy: last ? point.y - last.y : 0 };
  };

  private onLeave = () => {
    this.pointer = null;
  };

  /** Pushes points near the pointer along its movement, fading with distance. */
  private brushPoints() {
    const pointer = this.pointer;
    if (!pointer || !this.brush) return;
    const { x, y } = pointer;
    let { dx, dy } = pointer;
    const speed = Math.hypot(dx, dy);
    // Clamp a jump, such as the pointer re-entering, so it cannot fling the grass.
    if (speed > 40) {
      dx *= 40 / speed;
      dy *= 40 / speed;
    }
    const r = this.brushRadius;
    for (const strand of this.strands) {
      for (const point of strand.points) {
        if (point.locked) continue;
        const d = Math.hypot(point.x - x, point.y - y);
        if (d > r) continue;
        const k = (1 - d / r) * this.brush * 0.1;
        point.force(dx * k, dy * k);
      }
    }
    // Movement is used once; a still pointer leaves the grass alone.
    pointer.dx = pointer.dy = 0;
  }

  override update() {
    super.update();
    this.draw();
  }

  /** Draws each strand as one smooth stroke through its points, and moves seed heads to the tips. */
  draw() {
    const f = (value: number) => Math.round(value * 10) / 10;
    for (const strand of this.strands) {
      const p = strand.points;
      let d = `M${f(p[0].x)} ${f(p[0].y)}`;
      for (let i = 1; i < p.length - 1; i++) {
        d += `Q${f(p[i].x)} ${f(p[i].y)} ${f((p[i].x + p[i + 1].x) / 2)} ${f((p[i].y + p[i + 1].y) / 2)}`;
      }
      const tip = p[p.length - 1];
      d += `L${f(tip.x)} ${f(tip.y)}`;
      strand.element.setAttribute("d", d);
      if (strand.head) {
        const before = p[p.length - 2];
        const angle = (Math.atan2(tip.y - before.y, tip.x - before.x) * 180) / Math.PI + 90;
        strand.head.setAttribute("transform", `translate(${f(tip.x)} ${f(tip.y)}) rotate(${f(angle)})`);
      }
    }
  }
}
