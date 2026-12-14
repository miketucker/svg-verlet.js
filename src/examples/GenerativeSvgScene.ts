import type { SceneOptions } from "../svg/Scene";
import { ColorSvgScene } from "./ColorSvgScene";

export interface GenerativeOptions {
  /** How the strands are arranged: concentric rings, a sunflower-style spiral, or a square grid. */
  layout?: "rings" | "spiral" | "grid";
  /** Number of strands. */
  count?: number;
  /** Distance between rings, spiral turns or grid cells, in SVG units. */
  spacing?: number;
  /** Spiral: degrees turned between one strand and the next (137.5 is the golden angle). */
  spiralAngle?: number;
  /**
   * Spiral: how the radius grows with each strand. 0.5 packs strands evenly like seeds in a
   * sunflower; 1 makes an Archimedean spiral that thins out toward the edge.
   */
  spiralSpread?: number;
  /** Verlet sticks in each strand. */
  segments?: number;
  /** Length of each strand, in SVG units. */
  length?: number;
  /** Direction each strand points, in degrees (0 is right, 90 is down). */
  angle?: number;
  /** fixed: every strand points the same way. radial: the angle is measured from the layout's centre. */
  orient?: "fixed" | "radial";
}

const DEFAULTS: Required<GenerativeOptions> = {
  layout: "rings",
  count: 45,
  spacing: 60,
  spiralAngle: 137.508,
  spiralSpread: 0.5,
  segments: 3,
  length: 35.36,
  angle: 45,
  orient: "fixed",
};

/**
 * Plants many copies of a strand, pinned at its root, in a generated layout.
 * The SVG supplies the look: the lines in Verlets (colour, caps, and stroke widths, which taper
 * from the first line's to the last's), one circle in Locks and one in Wind. Wind acts on each strand's tip.
 */
export class GenerativeSvgScene extends ColorSvgScene {
  generative: Required<GenerativeOptions>;

  constructor(options: SceneOptions & GenerativeOptions = {}) {
    super(options);
    this.generative = { ...DEFAULTS, ...options };
    // Strands may cross or touch; only a strand's own joints should share points.
    this.snapDist = 0.001;
  }

  override onLoaded() {
    const svg = this.container.find("svg")[0] as SVGSVGElement | undefined;
    if (!svg || this.isUnloaded) return;
    this.svg = svg;
    this.addNewElements();
    super.onLoaded();
  }

  /**
   * A strand count that completes the layout at a density level (1 and up): whole rings
   * (1, 6, 15, 28, 45...), full odd-sided squares (1, 9, 25, 49...), or Fibonacci numbers for the
   * spiral (13, 21, 34, 55...), the counts at which a sunflower spiral looks finished.
   */
  static countFor(layout: GenerativeOptions["layout"], density: number) {
    const level = Math.max(1, Math.round(density));
    if (layout === "grid") return (2 * level - 1) ** 2;
    if (layout === "spiral") {
      let [a, b] = [8, 13];
      for (let i = 1; i < level; i++) [a, b] = [b, a + b];
      return b;
    }
    return (level + 1) * (2 * level + 1);
  }

  /** Root positions for each strand, centred on 0,0, with the angle of each from the centre. */
  positions() {
    const { layout, count, spacing, spiralAngle, spiralSpread } = this.generative;
    const positions: { x: number; y: number; around: number }[] = [];
    if (layout === "spiral") {
      const step = spiralAngle * Math.PI / 180;
      for (let i = 0; i < count; i++) {
        const around = i * step;
        const distance = spacing * 0.5 * Math.pow(i, spiralSpread);
        positions.push({ x: Math.cos(around) * distance, y: Math.sin(around) * distance, around });
      }
    } else if (layout === "grid") {
      const columns = Math.ceil(Math.sqrt(count));
      const rows = Math.ceil(count / columns);
      for (let i = 0; i < count; i++) {
        const x = (i % columns - (columns - 1) / 2) * spacing;
        const y = (Math.floor(i / columns) - (rows - 1) / 2) * spacing;
        positions.push({ x, y, around: Math.atan2(y, x) });
      }
    } else {
      // Rings hold 1, 5, 9, 13... strands, filled from the centre out.
      for (let ring = 0; positions.length < count; ring++) {
        const inRing = ring * 4 + 1;
        for (let i = 0; i < inRing && positions.length < count; i++) {
          const around = 2 * Math.PI * i / inRing;
          positions.push({ x: Math.cos(around) * ring * spacing, y: Math.sin(around) * ring * spacing, around });
        }
      }
    }
    return positions;
  }

  addNewElements = () => {
    const verletGroup = this.svg.querySelector("#Verlets");
    const lockGroup = this.svg.querySelector("#Locks");
    const windGroup = this.svg.querySelector("#Wind");
    const lines = verletGroup ? [...verletGroup.querySelectorAll("line")] : [];
    const lock = lockGroup?.querySelector("circle");
    const wind = windGroup?.querySelector("circle");
    if (!verletGroup || !lockGroup || !windGroup || !lines.length || !lock || !wind) return;

    const { segments, length, angle, orient } = this.generative;
    const positions = this.positions();
    const reach = Math.max(0, ...positions.map(({ x, y }) => Math.hypot(x, y)));
    const radius = reach + length + 60;
    this.setSize(radius * 2, radius * 2);

    const firstWidth = parseFloat(lines[0].getAttribute("stroke-width") ?? "1");
    const lastWidth = parseFloat(lines[lines.length - 1].getAttribute("stroke-width") ?? String(firstWidth));
    const step = length / Math.max(1, segments);
    const round = (value: number) => String(Math.round(value * 10000) / 10000);

    positions.forEach(({ x, y, around }, strand) => {
      // A tiny, unique sideways nudge keeps strands that land on each other from merging.
      const rootX = radius + x + strand * 0.003;
      const rootY = radius + y;
      const direction = (angle * Math.PI / 180) + (orient === "radial" ? around : 0);
      const dx = Math.cos(direction) * step;
      const dy = Math.sin(direction) * step;

      const newLock = lock.cloneNode(true) as Element;
      this.assignCirclePosition(newLock, rootX, rootY);
      lockGroup.append(newLock);
      const newWind = wind.cloneNode(true) as Element;
      this.assignCirclePosition(newWind, rootX + dx * segments, rootY + dy * segments);
      windGroup.append(newWind);

      for (let i = 0; i < segments; i++) {
        const line = lines[0].cloneNode(true) as Element;
        line.setAttribute("x1", round(rootX + dx * i));
        line.setAttribute("y1", round(rootY + dy * i));
        line.setAttribute("x2", round(rootX + dx * (i + 1)));
        line.setAttribute("y2", round(rootY + dy * (i + 1)));
        // Taper from the template's first stroke width to its last.
        const t = segments > 1 ? i / (segments - 1) : 0;
        line.setAttribute("stroke-width", round(firstWidth + (lastWidth - firstWidth) * t));
        verletGroup.append(line);
      }
    });
    for (const line of lines) line.remove();
    wind.remove();
    lock.remove();
  };

  assignCirclePosition(circle: Element, x: number, y: number) {
    circle.setAttribute("cx", String(x));
    circle.setAttribute("cy", String(y));
  }
}
