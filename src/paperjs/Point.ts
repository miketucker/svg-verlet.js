import type { Point as VerletPoint } from "../verlet/Point";

export class Point {
  constructor(public verletPoint: VerletPoint, public paperPoint: PaperPoint) {}

  update() {
    this.paperPoint.x = this.verletPoint.x;
    return this.paperPoint.y = this.verletPoint.y;
  }
}
