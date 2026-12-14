import type { BaseScene } from "../BaseScene";
import type { Point } from "../verlet/Point";
import { BasePlugin } from "./BasePlugin";

/**
 * Keeps points inside a box that turns about its centre, like a tumble drum.
 * The walls carry their own motion, so a turning wall scoops up what rests on it.
 * bounce is the share of speed kept when hitting a wall; friction is how much the wall drags
 * a sliding point along with it. Give it an SVG rect to have the box drawn.
 */
export class RotatingBox extends BasePlugin {
  points: Point[] = [];
  /** Turned so far, in radians. */
  angle = 0;

  constructor(
    public cx = 0,
    public cy = 0,
    public width = 800,
    public height = 600,
    /** Radians per frame; negative turns anticlockwise. */
    public spin = 0.005,
    public bounce = 0.2,
    public friction = 0.6,
    public element: SVGRectElement | null = null,
  ) {
    super();
  }

  init(scene: BaseScene) {
    super.init(scene);
    this.points = scene.points.filter(point => !point.locked);
    this.draw();
  }

  update() {
    this.angle += this.spin;
    this.draw();
  }

  // Runs after the sticks are solved, so nothing is drawn past a wall.
  afterConstraints = () => {
    const cos = Math.cos(this.angle);
    const sin = Math.sin(this.angle);
    const halfW = this.width / 2;
    const halfH = this.height / 2;
    const keep = 1 - this.friction;
    for (const point of this.points) {
      // Into the box's own frame.
      const dx = point.x - this.cx;
      const dy = point.y - this.cy;
      let lx = dx * cos + dy * sin;
      let ly = -dx * sin + dy * cos;
      const outX = lx > halfW ? 1 : lx < -halfW ? -1 : 0;
      const outY = ly > halfH ? 1 : ly < -halfH ? -1 : 0;
      if (!outX && !outY) continue;
      if (outX) lx = outX * halfW;
      if (outY) ly = outY * halfH;
      const x = this.cx + lx * cos - ly * sin;
      const y = this.cy + lx * sin + ly * cos;
      // The wall's own velocity where the point touches it.
      const wallX = -this.spin * (y - this.cy);
      const wallY = this.spin * (x - this.cx);
      // The point's velocity relative to the wall, in the box's frame.
      const vx = point.x - point.oldX - wallX;
      const vy = point.y - point.oldY - wallY;
      let vlx = vx * cos + vy * sin;
      let vly = -vx * sin + vy * cos;
      if (outX) {
        if (vlx * outX > 0) vlx *= -this.bounce;
        vly *= keep;
      }
      if (outY) {
        if (vly * outY > 0) vly *= -this.bounce;
        vlx *= keep;
      }
      point.x = x;
      point.y = y;
      point.oldX = x - (wallX + vlx * cos - vly * sin);
      point.oldY = y - (wallY + vlx * sin + vly * cos);
    }
  };

  draw() {
    const rect = this.element;
    if (!rect) return;
    rect.setAttribute("x", String(-this.width / 2));
    rect.setAttribute("y", String(-this.height / 2));
    rect.setAttribute("width", String(this.width));
    rect.setAttribute("height", String(this.height));
    const degrees = Math.round(((this.angle * 180) / Math.PI) * 100) / 100;
    rect.setAttribute("transform", `translate(${this.cx} ${this.cy}) rotate(${degrees})`);
  }
}
