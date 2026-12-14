import { BaseScene } from "../BaseScene";
import type { Point } from "../verlet/Point";
import { General } from "../util/General";
import { BasePlugin } from "./BasePlugin";

export class MousePull extends BasePlugin {
  static offsetX = 0;
  static offsetY = 0;

  offsetX = 0;
  offsetY = 0;
  mouse = { x: -9999, y: -9999, down: 0 };
  svg: SVGSVGElement | null = null;
  dom: Element | null = null;
  points: Point[] = [];
  strength: number;
  downStrength: number;

  constructor(strength?: number | null, mouseDownStrength?: number | null) {
    super();
    this.strength = strength ?? 0.004;
    this.downStrength = mouseDownStrength ?? 0.01;
  }

  init(scene: BaseScene) {
    super.init(scene);
    this.dom = scene.dom;
    this.mouse.down = 0;
    this.points = scene.points.filter(point => !point.locked);
    if (scene.isMobile()) this.initMobile();
    else this.initDesktop();

    window.addEventListener("resize", this.onResize);
    this.dom?.addEventListener("onSceneLoaded", this.onResize);
    this.onResize();
  }

  unload = () => {
    window.removeEventListener("resize", this.onResize);
    this.dom?.removeEventListener("onSceneLoaded", this.onResize);
    document.removeEventListener("touchmove", this.onTouchMove);
    document.removeEventListener("touchend", this.onTouchEnd);
    document.removeEventListener("touchstart", this.onTouchStart);
    document.removeEventListener("mousemove", this.onMouseMove);
    document.removeEventListener("mousedown", this.onMouseDown);
    document.removeEventListener("mouseup", this.onMouseUp);
  };

  onResize = () => {
    const offset = $(this.dom).offset();
    if (offset) {
      this.offsetX = offset.left;
      this.offsetY = offset.top;
    }
  };

  initMobile = () => {
    document.addEventListener("touchmove", this.onTouchMove, { passive: false });
    document.addEventListener("touchend", this.onTouchEnd);
    document.addEventListener("touchstart", this.onTouchStart);
  };

  onTouchStart = () => this.mouse.down = 1;

  onTouchEnd = () => {
    this.mouse.down = 0;
    this.mouse.x = this.mouse.y = -9999;
  };

  initDesktop = () => {
    this.mouse.down = 1;
    document.addEventListener("mousemove", this.onMouseMove);
    document.addEventListener("mousedown", this.onMouseDown);
    document.addEventListener("mouseup", this.onMouseUp);
  };

  onMouseDown = () => this.mouse.down = 2;
  onMouseUp = () => this.mouse.down = 1;

  onMouseMove = (event: MouseEvent) => this.moveTo(event.clientX, event.clientY, event.pageX, event.pageY);

  // SVG coordinates under the pointer, allowing for any viewBox offset or scale.
  moveTo(clientX: number, clientY: number, pageX: number, pageY: number) {
    if (this.dom instanceof SVGSVGElement) {
      const point = General.svgPoint(this.dom, clientX, clientY);
      this.mouse.x = point.x;
      this.mouse.y = point.y;
      return;
    }
    this.onResize();
    this.mouse.x = pageX - this.offsetX;
    this.mouse.y = pageY - this.offsetY;
  }

  onTouchMove = (event: TouchEvent) => {
    const touch = event.touches[0];
    if (!touch) return null;
    this.moveTo(touch.clientX, touch.clientY, touch.pageX, touch.pageY);
    event.preventDefault();
    return null;
  };

  update = () => {
    if (this.mouse.down < 1) return;
    const strength = this.mouse.down > 1 ? this.downStrength : this.strength;
    const amount = strength * BaseScene.currentTimeStep * 0.1;
    for (const point of this.points) {
      const dx = this.mouse.x - point.x;
      const dy = this.mouse.y - point.y;
      if (dx * dx + dy * dy < 10000) point.force(dx * amount, dy * amount);
    }
  };
}
