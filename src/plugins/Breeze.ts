import { BaseScene } from "../BaseScene";
import { improvedNoise } from "../util/ImprovedNoise";
import type { Point } from "../verlet/Point";
import { BasePlugin } from "./BasePlugin";

/**
 * A steady sideways wind with gusts that roll across the scene as waves, for grass and the like.
 * Unlike Wind, whose force wanders in every direction, a breeze leans one way, and its gusts are
 * crests travelling in that direction, one wavelength (1 / scale) apart.
 */
export class Breeze extends BasePlugin {
  points: Point[] = [];
  /** Push toward +x each frame; negative blows the other way. */
  strength = 0.014;
  /** 0 to 2: how strong the wave crests are compared with the calm air between them. */
  gust = 1;
  /** How fast the waves travel across, in wavelengths per frame. */
  speed = 0.005;
  /** Waves per SVG unit: higher values make shorter waves, closer together. */
  scale = 0.0015;
  /** Share of the push that goes up and down as well, so tips bob a little. */
  lift = 0.2;
  /** Extra wind for some points, such as the tips of blades: their force is multiplied by this (default 1). */
  gain = new Map<Point, number>();
  private time = Math.random() * 100;

  init(scene: BaseScene) {
    super.init(scene);
    this.points = scene.points.filter(point => !point.locked);
  }

  update() {
    const step = BaseScene.currentTimeStep;
    const sign = Math.sign(this.strength) || 1;
    for (const point of this.points) {
      // Phase by where the point was drawn, so a whole strand is caught by the same part of the wave.
      const x = point.originalX * this.scale;
      const phase = (x - this.time * sign) * Math.PI * 2;
      // A narrow crest of strong wind with calmer air between, rolling across in the wind's direction.
      const crest = Math.pow((1 + Math.sin(phase)) / 2, 2);
      // A little noise along the crest, so the wave is not ruler-straight.
      const ripple = 1 + improvedNoise.noise(x * 2, 0.5, this.time * 0.5) * 0.3;
      const swell = (0.25 + this.gust * 2 * crest) * ripple;
      const push = this.strength * swell * step * (this.gain.get(point) ?? 1);
      const bob = improvedNoise.noise(x * 6 + 7, point.originalY * this.scale, this.time * 2) * this.lift;
      point.force(push, Math.abs(push) * bob);
    }
    this.time += this.speed;
  }
}
