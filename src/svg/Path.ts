import type { Point } from "../verlet/Point";

export class Path {
  ab = 0;

  constructor(public svg: Element, public points: Point[], public closed = false) {}

  update() {
    const coordinates = this.points.map(({ x, y }) => x + "," + y);
    this.svg.setAttribute("d", "M" + coordinates.join("L") + (this.closed ? "Z" : ""));
  }
}
