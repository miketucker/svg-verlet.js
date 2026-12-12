import type { Point } from "../verlet/Point";

export class PolyLine {
  ab = 0;

  constructor(public svg: Element, public points: Point[]) {}

  update() {
    let coordinates = "";
    for (const point of this.points) coordinates += point.x + "," + point.y + " ";
    this.svg.setAttribute("points", coordinates);
  }
}
