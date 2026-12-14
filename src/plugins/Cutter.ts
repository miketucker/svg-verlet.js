import type { BaseScene } from "../BaseScene";
import { General } from "../util/General";
import { BasePlugin } from "./BasePlugin";

/** Press and drag (mouse, pen or touch) to slice through any stick the pointer crosses. */
export class Cutter extends BasePlugin {
  enabled = true;
  svg: SVGSVGElement | null = null;
  last: { x: number; y: number } | null = null;
  pending: [number, number, number, number][] = [];

  init(scene: BaseScene) {
    super.init(scene);
    this.svg = scene.dom as SVGSVGElement | null;
    if (!this.svg) return;
    this.svg.style.touchAction = "none";
    this.svg.addEventListener("pointerdown", this.onPointerDown);
    window.addEventListener("pointermove", this.onPointerMove);
    window.addEventListener("pointerup", this.onPointerUp);
    window.addEventListener("pointercancel", this.onPointerUp);
  }

  unload = () => {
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
    this.last = this.position(event);
    event.preventDefault();
  };

  onPointerMove = (event: PointerEvent) => {
    if (!this.last) return;
    const next = this.position(event);
    this.pending.push([this.last.x, this.last.y, next.x, next.y]);
    this.last = next;
  };

  onPointerUp = () => this.last = null;

  update = () => {
    if (!this.pending.length) return;
    for (const stick of this.scene.sticks) {
      if (this.pending.some(([x1, y1, x2, y2]) => stick.intersects(x1, y1, x2, y2))) stick.torn = true;
    }
    this.pending = [];
  };
}
