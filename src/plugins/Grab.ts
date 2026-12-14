import type { BaseScene } from "../BaseScene";
import { General } from "../util/General";
import type { Point } from "../verlet/Point";
import { BasePlugin } from "./BasePlugin";

/**
 * Press near a point to pick it up and drag it; the sticks pull the rest along.
 * Letting go throws the point with the speed of the drag.
 */
export class Grab extends BasePlugin {
  enabled = true;
  /** How close, in SVG units, the pointer must be to pick up a point. */
  radius = 24;
  svg: SVGSVGElement | null = null;
  held: Point | null = null;
  target = { x: 0, y: 0 };
  previous = { x: 0, y: 0 };
  lastTarget = { x: 0, y: 0 };

  constructor(radius?: number) {
    super();
    if (radius) this.radius = radius;
  }

  init(scene: BaseScene) {
    super.init(scene);
    this.svg = scene.dom as SVGSVGElement | null;
    if (!this.svg) return;
    this.svg.style.touchAction = "none";
    this.svg.style.cursor = "grab";
    this.svg.addEventListener("pointerdown", this.onPointerDown);
    window.addEventListener("pointermove", this.onPointerMove);
    window.addEventListener("pointerup", this.onPointerUp);
    window.addEventListener("pointercancel", this.onPointerUp);
  }

  unload = () => {
    this.release();
    this.svg?.removeEventListener("pointerdown", this.onPointerDown);
    window.removeEventListener("pointermove", this.onPointerMove);
    window.removeEventListener("pointerup", this.onPointerUp);
    window.removeEventListener("pointercancel", this.onPointerUp);
  };

  position(event: PointerEvent) {
    return General.svgPoint(this.svg as SVGSVGElement, event.clientX, event.clientY);
  }

  onPointerDown = (event: PointerEvent) => {
    if (!this.enabled) return;
    const at = this.position(event);
    let best: Point | null = null;
    let bestDistance = this.radius * this.radius;
    for (const point of this.scene.points) {
      const distance = (point.x - at.x) ** 2 + (point.y - at.y) ** 2;
      if (!point.locked && distance < bestDistance) {
        best = point;
        bestDistance = distance;
      }
    }
    if (!best) return;
    this.held = best;
    best.down = true;
    this.target = at;
    this.previous = { ...at };
    this.lastTarget = { ...at };
    if (this.svg) this.svg.style.cursor = "grabbing";
    event.preventDefault();
  };

  onPointerMove = (event: PointerEvent) => {
    if (this.held) this.target = this.position(event);
  };

  onPointerUp = () => this.release();

  release() {
    const point = this.held;
    if (!point) return;
    point.down = false;
    // Keep the drag's speed so the point is thrown rather than dropped.
    point.oldX = point.x - (this.target.x - this.previous.x);
    point.oldY = point.y - (this.target.y - this.previous.y);
    this.held = null;
    if (this.svg) this.svg.style.cursor = "grab";
  }

  update = () => {
    if (!this.held) return;
    this.previous = { ...this.lastTarget };
    this.lastTarget = { ...this.target };
    this.place();
  };

  // Snap back to the pointer after the sticks are solved, so the held point never lags.
  afterConstraints = () => this.place();

  place() {
    const point = this.held;
    if (!point) return;
    point.x = this.target.x;
    point.y = this.target.y;
  }
}
