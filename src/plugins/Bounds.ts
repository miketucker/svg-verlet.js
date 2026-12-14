import type { BaseScene } from "../BaseScene";
import type { Point } from "../verlet/Point";
import { BasePlugin } from "./BasePlugin";

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Keeps points inside a box (the SVG's viewBox unless one is given).
 * bounce is the share of speed kept when hitting a wall; friction slows sliding along it.
 */
export class Bounds extends BasePlugin {
  points: Point[] = [];
  box: Box = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };

  constructor(public sides: Partial<Box> = {}, public bounce = 0.3, public friction = 0.2) {
    super();
  }

  init(scene: BaseScene) {
    super.init(scene);
    this.points = scene.points.filter(point => !point.locked);
    const viewBox = (scene.dom as SVGSVGElement | null)?.viewBox?.baseVal;
    if (viewBox?.width) {
      this.box = { ...this.box, left: viewBox.x, right: viewBox.x + viewBox.width, bottom: viewBox.y + viewBox.height };
    }
    this.box = { ...this.box, ...this.sides };
  }

  // Runs after the sticks are solved, so nothing is drawn past a wall.
  afterConstraints = () => {
    const { left, top, right, bottom } = this.box;
    const keep = 1 - this.friction;
    for (const point of this.points) {
      if (point.y > bottom) this.hit(point, "y", bottom, "x", keep);
      else if (point.y < top) this.hit(point, "y", top, "x", keep);
      if (point.x < left) this.hit(point, "x", left, "y", keep);
      else if (point.x > right) this.hit(point, "x", right, "y", keep);
    }
  };

  hit(point: Point, axis: "x" | "y", wall: number, along: "x" | "y", keep: number) {
    const old = axis === "x" ? "oldX" : "oldY";
    const oldAlong = along === "x" ? "oldX" : "oldY";
    const speed = point[axis] - point[old];
    point[axis] = wall;
    point[old] = wall + speed * this.bounce;
    point[oldAlong] = point[along] - (point[along] - point[oldAlong]) * keep;
  }
}
