import type { Point } from "./Point";

export class Stick {
  torn = false;
  tearResist = 9999;
  /** Fraction of the length error corrected per pass: 1 is rigid, lower values are springy. */
  stiffness = 1;
  hypotenuse: number;
  contract: () => null;

  constructor(public pointa: Point, public pointb: Point) {
    const dx = pointa.x - pointb.x;
    const dy = pointa.y - pointb.y;
    this.hypotenuse = Math.sqrt(dx * dx + dy * dy);

    const weightA = pointa.locked ? 0 : pointb.locked ? 1 : 0.5;
    const weightB = pointb.locked ? 0 : pointa.locked ? 1 : 0.5;
    this.contract = () => {
      if (this.torn || (!weightA && !weightB)) return null;

      const dx = this.pointb.x - this.pointa.x;
      const dy = this.pointb.y - this.pointa.y;
      const length = Math.sqrt(dx * dx + dy * dy);
      if (length > this.tearResist) {
        this.torn = true;
        return null;
      }
      if (length === 0) return null;

      const difference = (this.hypotenuse - length) * this.stiffness;
      const offsetX = difference * dx / length;
      const offsetY = difference * dy / length;

      if (weightA) {
        this.pointa.x -= offsetX * weightA;
        this.pointa.y -= offsetY * weightA;
      }
      if (weightB) {
        this.pointb.x += offsetX * weightB;
        this.pointb.y += offsetY * weightB;
      }
      return null;
    };
  }

  /** Whether the segment p1-p2 crosses this stick. */
  intersects(x1: number, y1: number, x2: number, y2: number) {
    const { x: x3, y: y3 } = this.pointa;
    const { x: x4, y: y4 } = this.pointb;
    const denominator = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3);
    if (denominator === 0) return false;
    const t = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / denominator;
    const u = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / denominator;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1;
  }
}
