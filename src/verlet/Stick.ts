import type { Point } from "./Point";

export class Stick {
  torn = false;
  tearResist = 9999;
  hypotenuse: number;
  contract: () => null;

  constructor(public pointa: Point, public pointb: Point) {
    const dx = pointa.x - pointb.x;
    const dy = pointa.y - pointb.y;
    this.hypotenuse = Math.sqrt(dx * dx + dy * dy);

    const weightA = pointa.locked ? 0 : pointb.locked ? 1 : 0.5;
    const weightB = pointb.locked ? 0 : pointa.locked ? 1 : 0.5;
    this.contract = () => {
      if (!weightA && !weightB) return null;

      const dx = this.pointb.x - this.pointa.x;
      const dy = this.pointb.y - this.pointa.y;
      const length = Math.sqrt(dx * dx + dy * dy);
      if (length > this.tearResist) this.torn = true;
      if (length === 0) return null;

      const difference = this.hypotenuse - length;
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
}
