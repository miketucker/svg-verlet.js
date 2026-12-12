import type { BaseScene } from "../BaseScene";
import { improvedNoise } from "../util/ImprovedNoise";
import { BasePlugin } from "./BasePlugin";

export class NoiseWarp extends BasePlugin {
  speed = 0.01;
  zoom = 0.002;
  strength = 0.1;
  offsetX = 1;
  offsetY = 1;
  offsetZ = 2;
  skip = 0;

  init(scene: BaseScene) {
    super.init(scene);
    for (const point of scene.points) {
      point.warpDampen = Math.max(improvedNoise.noise(point.x * 0.1, point.y * 0.1, 1) * 0.2 + 0.1, 0.01);
    }
  }

  update() {
    if (!this.scene) return;
    for (const point of this.scene.points) {
      const damping = point.warpDampen;
      if (damping === undefined) continue;
      const y = point.y * this.zoom + this.offsetY;
      const noiseX = improvedNoise.noise(point.x * this.zoom + this.offsetX, y, this.offsetZ);
      point.x += (point.originalX + noiseX * this.strength - point.x) * damping;
      const noiseY = improvedNoise.noise(point.x * this.zoom + 1 + this.offsetX, y, this.offsetZ);
      point.y += (point.originalY + noiseY * this.strength - point.y) * damping;
    }
    this.offsetZ += this.speed;
    for (const point of this.scene.elementPoints) point.update();
  }
}
