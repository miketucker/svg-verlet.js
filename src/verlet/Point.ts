import type { BaseScene } from "../BaseScene";

export class Point {
  static scene: BaseScene | null = null;

  down = false;
  dead?: boolean;
  warpDampen?: number;
  oldX: number;
  oldY: number;
  originalX: number;
  originalY: number;
  forceX = 0;
  forceY = 0;
  /** Share of last frame's velocity kept each frame: 1 never slows, lower values settle faster. */
  friction = 1;

  constructor(public x: number, public y: number, public locked = false) {
    this.originalX = this.oldX = x;
    this.originalY = this.oldY = y;
  }

  setPos(x: number, y: number) {
    this.x = this.oldX = x;
    return this.y = this.oldY = y;
  }

  force(x: number, y: number) {
    this.forceX += x;
    return this.forceY += y;
  }

  update() {
    if (this.dead || this.down || this.locked) return null;

    const { x, y } = this;
    this.x += (x - this.oldX) * this.friction + this.forceX;
    this.y += (y - this.oldY) * this.friction + this.forceY;
    this.oldX = x;
    this.oldY = y;
    this.forceX = this.forceY = 0;
    return null;
  }
}
