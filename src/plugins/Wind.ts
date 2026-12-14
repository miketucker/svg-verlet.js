import { BaseScene } from "../BaseScene";
import { improvedNoise } from "../util/ImprovedNoise";
import type { Point } from "../verlet/Point";
import { BasePlugin } from "./BasePlugin";

export class Wind extends BasePlugin {
  speed = 0.01;
  zoom = 0.002;
  strength = 0.1;
  windPoints: Point[] = [];
  offsetX = 1;
  offsetY = 1;
  id = "instance" + Math.floor(Math.random() * 10000);
  offsetZ = Math.random() * 100;
  skip = 0;
  /** Extra wind for some points, such as a sail: their force is multiplied by this (default 1). */
  gain = new Map<Point, number>();

  constructor(public useSvgPoints = false) {
    super();
  }

  init(scene: BaseScene) {
    super.init(scene);
    this.windPoints = [];
    if (this.useSvgPoints) {
      for (const element of scene.dom?.querySelectorAll('[id^="Wind"] :is(circle,ellipse)') ?? []) {
        this.windPoints.push(scene.addPoint(element.getAttribute("cx"), element.getAttribute("cy")));
        element.remove();
      }
    } else {
      this.windPoints = scene.points.filter(point => !point.locked);
    }
  }

  update() {
    const strength = BaseScene.currentTimeStep * this.strength;
    for (const point of this.windPoints) {
      const x = point.x * this.zoom + this.offsetX;
      const y = point.y * this.zoom + this.offsetY;
      const gain = this.gain.get(point) ?? 1;
      point.force(
        improvedNoise.noise(x, y, this.offsetZ) * strength * gain,
        improvedNoise.noise(x + 1, y, this.offsetZ) * strength * gain,
      );
    }
    this.offsetZ += this.speed;
  }
}
