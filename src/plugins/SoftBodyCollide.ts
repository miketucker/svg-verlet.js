import type { BaseScene } from "../BaseScene";
import type { Scene, SoftBody } from "../svg/Scene";
import type { Point } from "../verlet/Point";
import { BasePlugin } from "./BasePlugin";

/**
 * Stops the scene's soft bodies (the SoftBodies group) from passing through each other.
 * Any corner found inside another body is pushed out through that body's nearest edge.
 */
export class SoftBodyCollide extends BasePlugin {
  bodies: SoftBody[] = [];

  init(scene: BaseScene) {
    super.init(scene);
    this.bodies = (scene as Scene).softBodies ?? [];
  }

  afterConstraints = () => {
    const boxes = this.bodies.map(body => SoftBodyCollide.boundingBox(body.points));
    for (let i = 0; i < this.bodies.length; i++) {
      for (let j = 0; j < this.bodies.length; j++) {
        if (i === j || !SoftBodyCollide.overlaps(boxes[i], boxes[j])) continue;
        for (const point of this.bodies[i].points) {
          if (SoftBodyCollide.contains(this.bodies[j].points, point.x, point.y)) {
            SoftBodyCollide.pushOut(point, this.bodies[j].points);
          }
        }
      }
    }
  };

  /** The soft body under a position in SVG coordinates, if any. */
  bodyAt(x: number, y: number) {
    return this.bodies.find(body => SoftBodyCollide.contains(body.points, x, y)) ?? null;
  }

  static boundingBox(points: Point[]) {
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const { x, y } of points) {
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    return { left, top, right, bottom };
  }

  static overlaps(a: ReturnType<typeof SoftBodyCollide.boundingBox>, b: typeof a) {
    return a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom;
  }

  static contains(polygon: Point[], x: number, y: number) {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const a = polygon[i];
      const b = polygon[j];
      if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  }

  // Moves the point and the edge it crossed halfway each, so momentum is shared.
  static pushOut(point: Point, polygon: Point[]) {
    let best: { a: Point; b: Point; t: number; x: number; y: number; distance: number } | null = null;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const a = polygon[j];
      const b = polygon[i];
      const ex = b.x - a.x;
      const ey = b.y - a.y;
      const lengthSquared = ex * ex + ey * ey || 1;
      const t = Math.max(0, Math.min(1, ((point.x - a.x) * ex + (point.y - a.y) * ey) / lengthSquared));
      const x = a.x + ex * t;
      const y = a.y + ey * t;
      const distance = (point.x - x) ** 2 + (point.y - y) ** 2;
      if (!best || distance < best.distance) best = { a, b, t, x, y, distance };
    }
    if (!best) return;

    const dx = best.x - point.x;
    const dy = best.y - point.y;
    point.x += dx * 0.5;
    point.y += dy * 0.5;
    for (const [edgePoint, share] of [[best.a, 1 - best.t], [best.b, best.t]] as const) {
      if (edgePoint.locked) continue;
      edgePoint.x -= dx * 0.5 * share;
      edgePoint.y -= dy * 0.5 * share;
    }
  }
}
