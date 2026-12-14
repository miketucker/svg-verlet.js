import type { Point } from "./Point";

/**
 * Holds a group of points to the shape they had when it was made, moved and turned as one piece
 * (shape matching). Each solve finds the best-fitting position and rotation of the original shape
 * and pulls every point toward its place in it: stiffness 1 makes the group rigid, lower values
 * let it flex and spring back like jelly.
 *
 * Pinned points (locked, or held by the pointer) count as far heavier than the rest, so a shape
 * with a pinned point turns about it instead of tearing away.
 */
export class Shape {
  /** Where each point sat when the shape was made. */
  rest: [number, number][];
  /** 0 to 1: how far the shape turns back toward its original angle. 0 lets it turn freely. */
  upright = 0;

  constructor(public points: Point[], public stiffness = 1) {
    this.rest = points.map(point => [point.x, point.y]);
  }

  static pinnedWeight = 1000;

  solve() {
    const { points, rest } = this;
    const count = points.length;
    if (count < 2) return;

    // Weighted centres, now and at rest.
    let total = 0;
    let cx = 0;
    let cy = 0;
    let rx = 0;
    let ry = 0;
    const weights = points.map(point => (point.locked || point.down ? Shape.pinnedWeight : 1));
    for (let i = 0; i < count; i++) {
      const weight = weights[i];
      total += weight;
      cx += points[i].x * weight;
      cy += points[i].y * weight;
      rx += rest[i][0] * weight;
      ry += rest[i][1] * weight;
    }
    cx /= total;
    cy /= total;
    rx /= total;
    ry /= total;

    // The rotation that best lines the rest shape up with the points (2D polar decomposition).
    let dot = 0;
    let cross = 0;
    for (let i = 0; i < count; i++) {
      const qx = rest[i][0] - rx;
      const qy = rest[i][1] - ry;
      const px = points[i].x - cx;
      const py = points[i].y - cy;
      dot += (qx * px + qy * py) * weights[i];
      cross += (qx * py - qy * px) * weights[i];
    }
    const angle = Math.atan2(cross, dot) * (1 - this.upright);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);

    const k = this.stiffness;
    for (let i = 0; i < count; i++) {
      const point = points[i];
      if (point.locked || point.down) continue;
      const qx = rest[i][0] - rx;
      const qy = rest[i][1] - ry;
      point.x += (cx + qx * cos - qy * sin - point.x) * k;
      point.y += (cy + qx * sin + qy * cos - point.y) * k;
    }
  }
}
