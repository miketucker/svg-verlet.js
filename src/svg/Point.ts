import type { Point as VerletPoint } from "../verlet/Point";

export class Point {
  lastValX = 0;
  lastValY = 0;

  constructor(public svg: Element, public ab: number, public point: VerletPoint) {}

  update() {
    const endpoint = this.ab === 1 ? 1 : 2;
    this.svg.setAttribute("x" + endpoint, String(this.point.x));
    this.svg.setAttribute("y" + endpoint, String(this.point.y));
    this.lastValX = this.point.x;
    return this.lastValY = this.point.y;
  }
}
