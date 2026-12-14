import { Scene, type SceneOptions } from "../svg/Scene";

export type ClothPattern = "square" | "triangle" | "patchwork" | "web";
export type ClothAttach = "rod" | "spaced" | "corners" | "center";

export interface ClothOptions {
  /** square: a woven grid. triangle: a triangular lattice. patchwork: a grid sewn from random patches, seams marked. web: a spiderweb. */
  pattern?: ClothPattern;
  /** Size of the cloth in SVG units (the web uses the smaller of the two as its diameter). */
  clothWidth?: number;
  clothHeight?: number;
  /** Cells across the cloth; the web uses it for its spokes and rings. */
  density?: number;
  /**
   * Which top points are pinned: rod (all of them), spaced (pins of them, evenly spread),
   * corners (the two ends) or center (one, in the middle). The web pins the top of its outer ring.
   */
  attach?: ClothAttach;
  /** Number of pins when attach is spaced. */
  pins?: number;
  /** Space above the cloth, in SVG units. */
  top?: number;
  /** Number of stretch shades: each line's class goes from stretch-0 (slack) up to the last one (about to tear). */
  shades?: number;
}

type Point2 = [number, number];

const SVG_NS = "http://www.w3.org/2000/svg";
const DEFAULTS: Required<ClothOptions> = {
  pattern: "square",
  clothWidth: 525,
  clothHeight: 315,
  density: 35,
  attach: "rod",
  pins: 6,
  top: 40,
  shades: 6,
};

/**
 * A cloth built in code and pinned along its top. Each thread is an SVG line, so with the
 * tearFactor option set, overstretched threads snap. Lines get a stretch-N class each frame
 * so CSS can show where the cloth is about to give, and pinned points get a marker in #Pins.
 */
export class ClothScene extends Scene {
  cloth: Required<ClothOptions>;
  shadeOf = new WeakMap<Element, number>();
  /**
   * Milliseconds the cloth hangs before it can tear. A cloth pinned at only a corner or two
   * swings down hard as it starts, and would otherwise rip at its pins before anyone touches it.
   */
  settleTime = 1500;
  private armed = false;

  constructor(options: SceneOptions & ClothOptions = {}) {
    super({ constraintIterations: 5, friction: 0.99, tearFactor: 2.6, ...options });
    this.cloth = { ...DEFAULTS, ...options };
  }

  override onLoaded() {
    const svg = this.container.find("svg")[0] as SVGSVGElement | undefined;
    if (!svg || this.isUnloaded) return;
    this.svg = svg;
    this.weave(svg);
    super.onLoaded();
  }

  /** Threads (pairs of points) and the candidates for pinning along the top, left to right. */
  pattern(): { threads: [Point2, Point2][]; top: Point2[]; seams?: Set<string> } {
    const { pattern, clothWidth: width, clothHeight: height, density } = this.cloth;
    const across = Math.max(2, Math.round(density));
    const spacing = width / across;

    if (pattern === "web") {
      const radius = Math.min(width, height) / 2;
      const spokes = Math.max(6, Math.round(across * 0.6));
      const rings = Math.max(2, Math.round(radius / spacing));
      const center: Point2 = [0, radius];
      const at = (ring: number, spoke: number): Point2 => {
        const angle = -Math.PI / 2 + 2 * Math.PI * spoke / spokes;
        const distance = radius * ring / rings;
        return [Math.cos(angle) * distance, radius + Math.sin(angle) * distance];
      };
      const threads: [Point2, Point2][] = [];
      for (let spoke = 0; spoke < spokes; spoke++) {
        threads.push([center, at(1, spoke)]);
        for (let ring = 1; ring <= rings; ring++) {
          if (ring < rings) threads.push([at(ring, spoke), at(ring + 1, spoke)]);
          threads.push([at(ring, spoke), at(ring, (spoke + 1) % spokes)]);
        }
      }
      // The upper part of the outer ring is what can be pinned.
      const top = Array.from({ length: spokes }, (_, spoke) => at(rings, spoke))
        .filter(([, y]) => y < radius * 0.6)
        .sort((a, b) => a[0] - b[0]);
      return { threads, top };
    }

    if (pattern === "triangle") {
      // Rows of equilateral triangles; odd rows sit half a cell in and hold one point fewer.
      const rowHeight = spacing * Math.sqrt(3) / 2;
      const rows = Math.max(2, Math.round(height / rowHeight) + 1);
      const at = (row: number, column: number): Point2 =>
        [-width / 2 + column * spacing + (row % 2 ? spacing / 2 : 0), row * rowHeight];
      const count = (row: number) => (row % 2 ? across : across + 1);
      const threads: [Point2, Point2][] = [];
      for (let row = 0; row < rows; row++) {
        for (let column = 0; column < count(row); column++) {
          if (column + 1 < count(row)) threads.push([at(row, column), at(row, column + 1)]);
          if (row + 1 >= rows) continue;
          // Down to the two nearest points of the next row.
          const below = row % 2 ? [column, column + 1] : [column - 1, column];
          for (const next of below) {
            if (next >= 0 && next < count(row + 1)) threads.push([at(row, column), at(row + 1, next)]);
          }
        }
      }
      return { threads, top: Array.from({ length: count(0) }, (_, column) => at(0, column)) };
    }

    // Square grid. Patchwork is the same weave, with the borders of random patches marked as seams.
    const rows = Math.max(1, Math.round(height / spacing));
    const at = (row: number, column: number): Point2 => [-width / 2 + column * spacing, row * spacing];
    const top = Array.from({ length: across + 1 }, (_, column) => at(0, column));
    const threads: [Point2, Point2][] = [];
    for (let row = 0; row <= rows; row++) {
      for (let column = 0; column <= across; column++) {
        if (column < across) threads.push([at(row, column), at(row, column + 1)]);
        if (row < rows) threads.push([at(row, column), at(row + 1, column)]);
      }
    }
    if (pattern !== "patchwork") return { threads, top };

    const seams = new Set<string>();
    const seam = (a: Point2, b: Point2) => seams.add(ClothScene.key(a, b));
    const taken = new Set<string>();
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < across; column++) {
        if (taken.has(`${row},${column}`)) continue;
        // A patch of 1 to 4 cells each way, shrunk to fit the free space.
        let patchWidth = Math.min(across - column, 1 + Math.floor(Math.random() * 4));
        const patchHeight = Math.min(rows - row, 1 + Math.floor(Math.random() * 4));
        for (let w = 1; w < patchWidth; w++) {
          if (taken.has(`${row},${column + w}`)) {
            patchWidth = w;
            break;
          }
        }
        for (let r = 0; r < patchHeight; r++) {
          for (let w = 0; w < patchWidth; w++) taken.add(`${row + r},${column + w}`);
        }
        for (let w = 0; w < patchWidth; w++) {
          seam(at(row, column + w), at(row, column + w + 1));
          seam(at(row + patchHeight, column + w), at(row + patchHeight, column + w + 1));
        }
        for (let r = 0; r < patchHeight; r++) {
          seam(at(row + r, column), at(row + r + 1, column));
          seam(at(row + r, column + patchWidth), at(row + r + 1, column + patchWidth));
        }
      }
    }
    return { threads, top, seams };
  }

  /** The same key for a thread whichever end comes first. */
  static key(a: Point2, b: Point2) {
    const [first, second] = a[0] < b[0] || (a[0] === b[0] && a[1] <= b[1]) ? [a, b] : [b, a];
    return first.join(",") + " " + second.join(",");
  }

  /** The candidate top points that get pinned, by the attach option. */
  pinned(top: Point2[]) {
    const { attach, pins } = this.cloth;
    if (!top.length) return [];
    if (attach === "corners") return top.length > 1 ? [top[0], top[top.length - 1]] : top;
    if (attach === "center") return [top[Math.floor((top.length - 1) / 2)]];
    if (attach === "spaced") {
      const count = Math.max(2, Math.min(top.length, Math.round(pins)));
      const chosen = new Set<Point2>();
      for (let i = 0; i < count; i++) chosen.add(top[Math.round(i * (top.length - 1) / (count - 1))]);
      return [...chosen];
    }
    return top;
  }

  weave(svg: SVGSVGElement) {
    const { clothWidth, clothHeight, top: topMargin, pattern } = this.cloth;
    const { threads, top, seams } = this.pattern();
    const size = pattern === "web" ? Math.min(clothWidth, clothHeight) : clothHeight;
    // Room on each side, and below for the cloth to sag.
    const width = clothWidth + 120;
    const height = topMargin + size * 1.5 + 60;
    this.setSize(width, height);
    const place = ([x, y]: Point2): Point2 => [width / 2 + x, topMargin + y];
    const round = (value: number) => String(Math.round(value * 1000) / 1000);

    const group = (id: string) => svg.querySelector(`[id^="${id}"]`) ?? svg.appendChild(this.group(id));
    const verlets = group("Verlets");
    const locks = group("Locks");
    const markers = group("Pins");

    for (const [a, b] of threads) {
      const [x1, y1] = place(a);
      const [x2, y2] = place(b);
      const element = document.createElementNS(SVG_NS, "line");
      element.setAttribute("x1", round(x1));
      element.setAttribute("y1", round(y1));
      element.setAttribute("x2", round(x2));
      element.setAttribute("y2", round(y2));
      element.setAttribute("class", "stretch-0");
      // Patchwork marks each thread as a seam or as the weave inside a patch.
      if (seams) element.setAttribute(seams.has(ClothScene.key(a, b)) ? "data-seam" : "data-weave", "");
      verlets.append(element);
    }
    for (const pin of this.pinned(top)) {
      const [cx, cy] = place(pin);
      for (const target of [locks, markers]) {
        const circle = document.createElementNS(SVG_NS, "circle");
        circle.setAttribute("cx", round(cx));
        circle.setAttribute("cy", round(cy));
        circle.setAttribute("r", "3");
        target.append(circle);
      }
    }
  }

  override onInit() {
    super.onInit();
    const factor = this.options.tearFactor;
    for (const stick of this.sticks) stick.tearResist = Infinity;
    this.options.tearFactor = factor;
    setTimeout(() => {
      if (this.isUnloaded) return;
      this.armed = true;
      this.setTearFactor(this.options.tearFactor);
    }, this.settleTime);
  }

  // Until the cloth has settled, only remember the setting.
  override setTearFactor(factor: number) {
    if (this.armed) super.setTearFactor(factor);
    else this.options.tearFactor = factor;
  }

  group(id: string) {
    const group = document.createElementNS(SVG_NS, "g");
    group.id = id;
    return group;
  }

  override update() {
    super.update();
    this.shadeByStretch();
  }

  shadeByStretch() {
    const { shades } = this.cloth;
    const limit = this.options.tearFactor > 1 ? this.options.tearFactor : 2;
    for (const [stick, { element }] of this.stickElements) {
      const dx = stick.pointb.x - stick.pointa.x;
      const dy = stick.pointb.y - stick.pointa.y;
      const stretch = Math.sqrt(dx * dx + dy * dy) / stick.hypotenuse - 1;
      // Shade 0 covers everything below 4% stretch; the rest spread up to the tearing point.
      const shade = stretch < 0.04 ? 0 : Math.min(shades - 1, 1 + Math.floor((stretch - 0.04) / (limit - 1.04) * (shades - 1)));
      if (this.shadeOf.get(element) !== shade) {
        this.shadeOf.set(element, shade);
        element.setAttribute("class", "stretch-" + shade);
      }
    }
  }
}
