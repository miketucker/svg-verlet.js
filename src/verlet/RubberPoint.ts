import { BaseScene } from "../BaseScene";
import { General } from "../util/General";
import { Point } from "./Point";

export class RubberPoint extends Point {
  static maxAmp = 0.02;
  static minAmp = 0.005;

  rubberAmplitude = General.randomFromRange(RubberPoint.minAmp, RubberPoint.maxAmp);
  rubberDamping = 0.1;
  rubberForceX = 0;
  rubberForceY = 0;

  update() {
    if (this.dead || this.down || this.locked) return null;
    this.rubberForceX = (this.originalX - this.x) * this.rubberAmplitude * BaseScene.currentTimeStep;
    this.rubberForceY = (this.originalY - this.y) * this.rubberAmplitude * BaseScene.currentTimeStep;
    this.x += this.rubberForceX;
    this.y += this.rubberForceY;
    return super.update();
  }

  static resetDefaults() {
    RubberPoint.minAmp = 0.02;
    return RubberPoint.maxAmp = 0.005;
  }
}
