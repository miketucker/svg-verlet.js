import { BaseScene } from "../BaseScene";
import type { Point } from "../verlet/Point";
import { BasePlugin } from "./BasePlugin";

export class Gravity extends BasePlugin {
  points: Point[] = [];
  mobileAmplitude = 0.1;
  x: number;
  y: number;

  constructor(y?: number | null, x?: number | null, public useMobileTilt = true) {
    super();
    this.y = y ?? 0.02;
    this.x = x ?? 0;
  }

  init = (scene: BaseScene) => {
    super.init(scene);
    this.points = scene.points.filter(point => !point.locked);
    if (this.useMobileTilt && scene.isMobile()) {
      const mobileY = -this.mobileAmplitude * this.y;
      const mobileX = this.x === 0 ? -mobileY : this.mobileAmplitude * this.x;

      window.ondevicemotion = event => {
        const acceleration = event.accelerationIncludingGravity;
        if (acceleration?.x != null && acceleration.y != null) {
          this.x = acceleration.x * mobileX;
          this.y = acceleration.y * mobileY;
        }
      };
    }
  };

  update = () => {
    const timeStep = BaseScene.currentTimeStep;
    for (const point of this.points) point.force(this.x * timeStep, this.y * timeStep);
  };
}
