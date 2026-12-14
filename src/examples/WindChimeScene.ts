import { Scene, type SceneOptions } from "../svg/Scene";
import { General } from "../util/General";
import type { Point } from "../verlet/Point";

export interface WindChimeOptions {
  /** Frequency of each tube relative to the lowest, which is 1. One tube per entry. */
  ratios?: number[];
  /** ramp: longest to shortest, left to right. arch: longest in the middle. */
  order?: "ramp" | "arch";
  /** Length of the lowest tube in SVG units; the others are shorter by the square root of their ratio, as real tubes are. */
  length?: number;
  /** Tube diameter and the distance between tube centres. */
  diameter?: number;
  spacing?: number;
  /** Radius of the striker beads hung between neighbouring tubes. */
  beadRadius?: number;
  /** How much bounce a strike keeps, 0 to 1. */
  bounce?: number;
  /** Slowest impact, in SVG units per frame, that rings a tube. */
  sensitivity?: number;
}

export interface ChimeTube {
  index: number;
  /** Frequency relative to the lowest tube. */
  ratio: number;
  length: number;
  top: Point;
  bottom: Point;
  element: SVGLineElement;
  /** Time of the last strike, to keep one knock from ringing twice. */
  struck: number;
  /** Timer that ends the tube's glow. */
  glow: number;
}

interface Bead {
  point: Point;
  element: SVGCircleElement;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const DEFAULTS: Required<WindChimeOptions> = {
  ratios: [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3, 2],
  order: "ramp",
  length: 300,
  diameter: 14,
  spacing: 46,
  beadRadius: 9,
  bounce: 0.35,
  sensitivity: 0.25,
};

/**
 * A wind chime built in code: a wooden bar on a cord, metal tubes hung beneath it, a striker bead
 * between each pair of tubes and a sail below the middle bead. Tubes and beads collide, so wind,
 * a drag or a swipe of the pointer through the tubes knocks them together, and each knock calls
 * onStrike with the tube and how hard it was hit (for sound).
 */
export class WindChimeScene extends Scene {
  chime: Required<WindChimeOptions>;
  tubes: ChimeTube[] = [];
  beads: Bead[] = [];
  /** The sail's points, which catch the wind. */
  sail: Point[] = [];
  /** The circle drawn for the sail, centred on its points each frame. */
  sailElement: SVGCircleElement | null = null;
  /** Centre line of the chime, in SVG units. */
  centerX = 0;
  onStrike?: (tube: ChimeTube, strength: number) => void;
  /** Swiping the pointer through the tubes knocks them. */
  strum = true;
  /** While true (for example while something is being dragged), the pointer does not strum. */
  strumPaused = () => false;

  private layout: {
    tubes: { x: number; top: number; length: number; ratio: number; index: number }[];
    beads: { x: number; y: number }[];
    sailTop: { x: number; y: number };
    sail: [number, number][];
    /** The bar's points and the apex of its hanger, held rigid together. */
    bar: [number, number][];
  } | null = null;
  private touching = new Set<string>();
  private pointer: { x: number; y: number } | null = null;
  private lastPointer: { x: number; y: number } | null = null;

  constructor(options: SceneOptions & WindChimeOptions = {}) {
    super({ constraintIterations: 16, friction: 0.996, ...options });
    this.chime = { ...DEFAULTS, ...options };
  }

  override onLoaded() {
    const svg = this.container.find("svg")[0] as SVGSVGElement | undefined;
    if (!svg || this.isUnloaded) return;
    this.svg = svg;
    this.build(svg);
    super.onLoaded();
  }

  /** Writes the chime into the SVG as groups the scene then parses into points and sticks. */
  build(svg: SVGSVGElement) {
    const { ratios, order, length, spacing } = this.chime;
    const count = ratios.length;
    // Which ratio hangs in each slot, left to right.
    const slots = ratios.map((ratio, index) => ({ ratio, index }));
    if (order === "arch") {
      const arranged: typeof slots = [];
      slots.forEach((slot, i) => (i % 2 ? arranged.push(slot) : arranged.unshift(slot)));
      slots.splice(0, count, ...arranged);
    }
    const lengths = slots.map(slot => length / Math.sqrt(slot.ratio));
    const longest = Math.max(...lengths);

    const width = count * spacing + 260;
    const centerX = (this.centerX = width / 2);
    const hookY = 30;
    const apexY = hookY + 40;
    const barY = apexY + 46;
    const tubeTop = barY + 26;
    const xAt = (slot: number) => centerX + (slot - (count - 1) / 2) * spacing;

    const tubes = slots.map((slot, i) => ({ x: xAt(i), top: tubeTop, length: lengths[i], ratio: slot.ratio, index: slot.index }));
    const beads = Array.from({ length: count - 1 }, (_, i) => ({
      x: (xAt(i) + xAt(i + 1)) / 2,
      y: tubeTop + 0.42 * Math.min(lengths[i], lengths[i + 1]),
    }));
    // The sail hangs from the bead nearest the middle.
    const middle = beads[Math.floor((beads.length - 1) / 2)] ?? { x: centerX, y: tubeTop + longest * 0.42 };
    const sailTop = { x: middle.x, y: tubeTop + longest + 36 };
    // A round sail: a ring of points hung from its top one.
    const sailRadius = 26;
    const sail: [number, number][] = Array.from({ length: 16 }, (_, i) => {
      const angle = -Math.PI / 2 + i * Math.PI / 8;
      return [sailTop.x + Math.cos(angle) * sailRadius, sailTop.y + sailRadius + Math.sin(angle) * sailRadius] as [number, number];
    });
    const layout = (this.layout = { tubes, beads, sailTop, sail, bar: [] as [number, number][] });
    this.setSize(width, sailTop.y + sailRadius * 2 + 50);

    const round = (value: number) => String(Math.round(value * 1000) / 1000);
    const group = (id: string) => {
      const g = document.createElementNS(SVG_NS, "g");
      g.id = id;
      svg.append(g);
      return g;
    };
    const line = (parent: Element, x1: number, y1: number, x2: number, y2: number, className = "") => {
      const element = document.createElementNS(SVG_NS, "line");
      element.setAttribute("x1", round(x1));
      element.setAttribute("y1", round(y1));
      element.setAttribute("x2", round(x2));
      element.setAttribute("y2", round(y2));
      if (className) element.setAttribute("class", className);
      parent.append(element);
      return element;
    };

    // Drawn back to front: cords, bar, sail, tubes, beads.
    const cords = group("Verlets-cords");
    const bar = group("Verlets-bar");
    const soft = group("SoftBodies");
    const tubeGroup = group("Verlets-tubes");
    const shine = group("Points-shine");
    // Beads are circles moved by the scene each frame (a zero-length line would not draw everywhere).
    const beadGroup = group("Beads");
    const locks = group("Locks");

    const lock = document.createElementNS(SVG_NS, "circle");
    lock.setAttribute("cx", round(centerX));
    lock.setAttribute("cy", round(hookY));
    lock.setAttribute("r", "3");
    locks.append(lock);
    line(cords, centerX, hookY, centerX, apexY, "cord");

    // The bar: points at each tube and each bead. With the apex it is made one rigid shape in onInit.
    const barXs = [xAt(0) - spacing * 0.7];
    tubes.forEach((tube, i) => {
      barXs.push(tube.x);
      if (i < beads.length) barXs.push(beads[i].x);
    });
    barXs.push(xAt(count - 1) + spacing * 0.7);
    barXs.forEach((x, i) => {
      if (i === 0 || i === barXs.length - 1) line(cords, centerX, apexY, x, barY, "cord");
      if (i > 0) line(bar, barXs[i - 1], barY, x, barY, "bar");
    });
    layout.bar = [...barXs.map(x => [x, barY] as [number, number]), [centerX, apexY]];

    for (const tube of tubes) {
      line(cords, tube.x, barY, tube.x, tube.top, "cord");
      const element = line(tubeGroup, tube.x, tube.top, tube.x, tube.top + tube.length, "tube");
      element.setAttribute("stroke-width", String(this.chime.diameter));
      // --pitch runs 0 (lowest) to 1 (highest), for styling by note.
      element.style.setProperty("--pitch", String(count > 1 ? tube.index / (count - 1) : 0));
      line(shine, tube.x, tube.top, tube.x, tube.top + tube.length, "shine");
    }
    for (const bead of beads) {
      line(cords, bead.x, barY, bead.x, bead.y, "cord");
      const circle = document.createElementNS(SVG_NS, "circle");
      circle.setAttribute("cx", round(bead.x));
      circle.setAttribute("cy", round(bead.y));
      circle.setAttribute("r", String(this.chime.beadRadius));
      circle.setAttribute("class", "bead");
      beadGroup.append(circle);
    }
    line(cords, middle.x, middle.y, sailTop.x, sailTop.y, "cord");
    const polygon = document.createElementNS(SVG_NS, "polygon");
    polygon.setAttribute("points", sail.map(point => point.map(round).join(",")).join(" "));
    // The ring of points does the physics; a true circle is drawn over its centre.
    polygon.setAttribute("class", "sail-frame");
    polygon.setAttribute("fill", "none");
    polygon.setAttribute("stroke", "none");
    polygon.setAttribute("data-stiffness", "1");
    soft.append(polygon);
    const disc = document.createElementNS(SVG_NS, "circle");
    disc.setAttribute("class", "sail");
    disc.setAttribute("r", round(sailRadius));
    disc.setAttribute("cx", round(sailTop.x));
    disc.setAttribute("cy", round(sailTop.y + sailRadius));
    svg.append(disc);
    this.sailElement = disc;
  }

  override onInit() {
    super.onInit();
    const layout = this.layout;
    if (!layout) return;
    // The parser shares points between lines that meet: find the one it made at each spot.
    const find = (x: number, y: number) => {
      let best = this.points[0];
      let bestDistance = Infinity;
      for (const point of this.points) {
        const distance = (point.originalX - x) ** 2 + (point.originalY - y) ** 2;
        if (distance < bestDistance) {
          best = point;
          bestDistance = distance;
        }
      }
      return best;
    };
    const tubeLines = [...this.svg.querySelectorAll<SVGLineElement>('[id^="Verlets-tubes"] line')];
    this.tubes = layout.tubes.map((tube, i) => ({
      index: tube.index,
      ratio: tube.ratio,
      length: tube.length,
      top: find(tube.x, tube.top),
      bottom: find(tube.x, tube.top + tube.length),
      element: tubeLines[i],
      struck: 0,
      glow: 0,
    }));
    const beadCircles = [...this.svg.querySelectorAll<SVGCircleElement>('[id^="Beads"] circle')];
    this.beads = layout.beads.map((bead, i) => ({ point: find(bead.x, bead.y), element: beadCircles[i] }));
    this.sail = layout.sail.map(([x, y]) => find(x, y));
    this.addShape(layout.bar.map(([x, y]) => find(x, y)));

    this.svg.addEventListener("pointermove", this.onPointerMove);
    this.svg.addEventListener("pointerleave", this.onPointerLeave);
    this.addPlugin({
      init: () => {},
      update: () => {},
      unload: () => {
        this.svg?.removeEventListener("pointermove", this.onPointerMove);
        this.svg?.removeEventListener("pointerleave", this.onPointerLeave);
      },
      afterConstraints: () => {
        this.strumTubes();
        this.collide();
      },
    });
  }

  override update() {
    super.update();
    for (const bead of this.beads) {
      bead.element.setAttribute("cx", String(Math.round(bead.point.x * 10) / 10));
      bead.element.setAttribute("cy", String(Math.round(bead.point.y * 10) / 10));
    }
    if (this.sailElement && this.sail.length) {
      let x = 0;
      let y = 0;
      for (const point of this.sail) {
        x += point.x / this.sail.length;
        y += point.y / this.sail.length;
      }
      this.sailElement.setAttribute("cx", String(Math.round(x * 10) / 10));
      this.sailElement.setAttribute("cy", String(Math.round(y * 10) / 10));
    }
  }

  onPointerMove = (event: PointerEvent) => {
    this.pointer = General.svgPoint(this.svg, event.clientX, event.clientY);
  };

  onPointerLeave = () => {
    this.pointer = this.lastPointer = null;
  };

  /** The pointer's path since the last frame knocks any tube or bead it crosses. */
  strumTubes() {
    const from = this.lastPointer;
    const to = this.pointer;
    this.lastPointer = to ? { ...to } : null;
    if (!this.strum || !from || !to || this.strumPaused()) return;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const speed = Math.hypot(dx, dy);
    if (speed < 0.5) return;
    // Hand the tube some of the swipe's speed, capped so a flick does not fling the chime.
    const push = Math.min(1, 5 / speed) * 0.35;
    for (const tube of this.tubes) {
      const t = WindChimeScene.crossing(from.x, from.y, to.x, to.y, tube.top.x, tube.top.y, tube.bottom.x, tube.bottom.y);
      if (t === null) continue;
      WindChimeScene.nudge(tube.top, dx * push * (1 - t), dy * push * (1 - t));
      WindChimeScene.nudge(tube.bottom, dx * push * t, dy * push * t);
      this.strike(tube, Math.min(speed * 0.08, 3));
    }
    for (const bead of this.beads) {
      const [, distance] = WindChimeScene.closestOnSegment(bead.point.x, bead.point.y, from.x, from.y, to.x, to.y);
      if (distance < this.chime.beadRadius) WindChimeScene.nudge(bead.point, dx * push, dy * push);
    }
  }

  /** Keeps beads and tubes from passing through each other, and rings the tubes they knock. */
  collide() {
    const { diameter, beadRadius } = this.chime;
    const touching = new Set<string>();
    this.tubes.forEach((tube, i) => {
      this.beads.forEach((bead, j) => {
        if (this.beadHitsTube(bead.point, tube, beadRadius + diameter / 2)) touching.add(`b${j}t${i}`);
      });
      for (let k = i + 1; k < this.tubes.length; k++) {
        if (this.tubesHit(tube, this.tubes[k], diameter)) touching.add(`t${i}t${k}`);
      }
    });
    this.touching = touching;
  }

  private beadHitsTube(bead: Point, tube: ChimeTube, reach: number) {
    const [t, distance, cx, cy] = WindChimeScene.closestOnSegment(bead.x, bead.y, tube.top.x, tube.top.y, tube.bottom.x, tube.bottom.y);
    if (distance >= reach) return false;
    const nx = distance ? (bead.x - cx) / distance : 1;
    const ny = distance ? (bead.y - cy) / distance : 0;
    const key = `b${this.beads.findIndex(b => b.point === bead)}t${this.tubes.indexOf(tube)}`;
    // Beads are light and the tubes heavy, so the bead takes most of the push.
    this.separate([[bead, 0.75]], [[tube.top, 0.25 * (1 - t)], [tube.bottom, 0.25 * t]], nx, ny, reach - distance, tube, key);
    return true;
  }

  private tubesHit(a: ChimeTube, b: ChimeTube, reach: number) {
    const [s, t, ax, ay, bx, by] = WindChimeScene.closestBetweenSegments(
      a.top.x, a.top.y, a.bottom.x, a.bottom.y, b.top.x, b.top.y, b.bottom.x, b.bottom.y,
    );
    const distance = Math.hypot(bx - ax, by - ay);
    if (distance >= reach) return false;
    const nx = distance ? (ax - bx) / distance : -1;
    const ny = distance ? (ay - by) / distance : 0;
    const key = `t${this.tubes.indexOf(a)}t${this.tubes.indexOf(b)}`;
    this.separate([[a.top, 0.5 * (1 - s)], [a.bottom, 0.5 * s]], [[b.top, 0.5 * (1 - t)], [b.bottom, 0.5 * t]], nx, ny, reach - distance, a, key, b);
    return true;
  }

  /**
   * Pushes two bodies apart along (nx, ny), the normal pointing from the second toward the first,
   * then trades their speed along it so they bounce. A new contact fast enough rings the tubes.
   */
  private separate(
    first: [Point, number][], second: [Point, number][], nx: number, ny: number, depth: number,
    tube: ChimeTube, key: string, other?: ChimeTube,
  ) {
    const velocity = (points: [Point, number][]) => {
      let total = 0;
      let vx = 0;
      let vy = 0;
      for (const [point, weight] of points) {
        vx += (point.x - point.oldX) * weight;
        vy += (point.y - point.oldY) * weight;
        total += weight;
      }
      return total ? [vx / total, vy / total] : [0, 0];
    };
    const [v1x, v1y] = velocity(first);
    const [v2x, v2y] = velocity(second);
    const closing = (v2x - v1x) * nx + (v2y - v1y) * ny;
    // Each weight is how much of the push and bounce that point takes.
    const total = [...first, ...second].reduce((sum, [, weight]) => sum + weight, 0) || 1;
    const bounce = closing > 0 ? closing * (1 + this.chime.bounce) : 0;
    const apply = (points: [Point, number][], sign: number) => {
      for (const [point, weight] of points) {
        if (point.locked || point.down) continue;
        const scale = weight / total;
        const move = sign * depth * scale;
        point.x += nx * move;
        point.y += ny * move;
        // Keep the push from adding speed, then add the bounce.
        point.oldX += nx * move - sign * nx * bounce * scale;
        point.oldY += ny * move - sign * ny * bounce * scale;
      }
    };
    apply(first, 1);
    apply(second, -1);
    if (!this.touching.has(key) && closing > this.chime.sensitivity) {
      this.strike(tube, closing);
      if (other) this.strike(other, closing);
    }
  }

  strike(tube: ChimeTube, strength: number) {
    const now = performance.now();
    if (now - tube.struck < 70) return;
    tube.struck = now;
    tube.element.classList.remove("ringing");
    // Restart the glow even when the tube was already glowing.
    void tube.element.getBoundingClientRect();
    tube.element.classList.add("ringing");
    clearTimeout(tube.glow);
    tube.glow = window.setTimeout(() => tube.element.classList.remove("ringing"), 180);
    this.onStrike?.(tube, strength);
  }

  static nudge(point: Point, dx: number, dy: number) {
    if (point.locked || point.down) return;
    point.oldX -= dx;
    point.oldY -= dy;
  }

  /** The closest point of a segment to (px, py): [t (0 to 1 along it), distance, x, y]. */
  static closestOnSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
    const dx = bx - ax;
    const dy = by - ay;
    const lengthSquared = dx * dx + dy * dy;
    const t = lengthSquared ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSquared)) : 0;
    const x = ax + dx * t;
    const y = ay + dy * t;
    return [t, Math.hypot(px - x, py - y), x, y] as const;
  }

  /** The closest points of two segments: [s, t, x1, y1, x2, y2], s and t running 0 to 1 along each. */
  static closestBetweenSegments(
    p1x: number, p1y: number, q1x: number, q1y: number, p2x: number, p2y: number, q2x: number, q2y: number,
  ) {
    const d1x = q1x - p1x, d1y = q1y - p1y, d2x = q2x - p2x, d2y = q2y - p2y;
    const rx = p1x - p2x, ry = p1y - p2y;
    const a = d1x * d1x + d1y * d1y, e = d2x * d2x + d2y * d2y, f = d2x * rx + d2y * ry;
    const clamp = (v: number) => Math.max(0, Math.min(1, v));
    let s = 0;
    let t = 0;
    if (a > 1e-9 && e > 1e-9) {
      const c = d1x * rx + d1y * ry;
      const b = d1x * d2x + d1y * d2y;
      const denominator = a * e - b * b;
      s = denominator > 1e-9 ? clamp((b * f - c * e) / denominator) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = clamp(-c / a);
      } else if (t > 1) {
        t = 1;
        s = clamp((b - c) / a);
      }
    }
    return [s, t, p1x + d1x * s, p1y + d1y * s, p2x + d2x * t, p2y + d2y * t] as const;
  }

  /** Where along the second segment the first crosses it (0 to 1), or null. */
  static crossing(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number) {
    const rX = bx - ax, rY = by - ay, sX = dx - cx, sY = dy - cy;
    const denominator = rX * sY - rY * sX;
    if (!denominator) return null;
    const u = ((cx - ax) * rY - (cy - ay) * rX) / denominator;
    const t = ((cx - ax) * sY - (cy - ay) * sX) / denominator;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? u : null;
  }
}
