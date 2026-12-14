import { BaseScene } from "../BaseScene";
import { improvedNoise } from "../util/ImprovedNoise";
import type { Point } from "../verlet/Point";
import { BasePlugin } from "./BasePlugin";

/**
 * Springs every free point back toward where it was drawn, so shapes stay readable.
 * The home position drifts through a Perlin noise field, which makes the shapes wobble in place.
 */
export class HomePull extends BasePlugin {
  points: Point[] = [];
  /** Spring strength toward home. 0 turns the pull off. */
  strength = 0.002;
  /** How far, in SVG units, the noise can move a point's home. */
  noise = 6;
  /** Spatial scale of the noise: higher values make neighbouring points move more independently. */
  zoom = 0.01;
  /** How fast the noise field changes. */
  speed = 0.006;
  offsetZ = Math.random() * 100;

  constructor(options: Partial<Pick<HomePull, "strength" | "noise" | "zoom" | "speed">> = {}) {
    super();
    Object.assign(this, options);
  }

  init(scene: BaseScene) {
    super.init(scene);
    this.points = scene.points.filter(point => !point.locked);
  }

  update() {
    const strength = this.strength * BaseScene.currentTimeStep;
    for (const point of this.points) {
      if (point.down) continue;
      let homeX = point.originalX;
      let homeY = point.originalY;
      if (this.noise) {
        const x = point.originalX * this.zoom;
        const y = point.originalY * this.zoom;
        homeX += improvedNoise.noise(x, y, this.offsetZ) * this.noise;
        homeY += improvedNoise.noise(x + 31.7, y, this.offsetZ) * this.noise;
      }
      point.force((homeX - point.x) * strength, (homeY - point.y) * strength);
    }
    this.offsetZ += this.speed;
  }
}
