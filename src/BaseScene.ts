import { QuadTree } from "./util/QuadTree";
import { Point } from "./verlet/Point";
import { RubberPoint } from "./verlet/RubberPoint";
import type { Stick } from "./verlet/Stick";

export interface Updatable {
  update(): void;
}

export type Coordinate = number | string | null | undefined;

export interface ScenePlugin extends Updatable {
  init(scene: BaseScene): void;
  unload(): void;
}

export interface SceneOptions<Context = never> {
  container?: string;
  verticalAlign?: string;
  horizontalAlign?: string;
  callback?: ((this: Context) => void) | null;
  file?: string | null;
  parseColors?: { lock: string; link: string };
}

export class BaseScene<Static = unknown, Context = never> {
  static currentTimeStep = 0;
  static tick = 0;

  isLoaded = false;
  isPlaying = true;
  dom: Element | null = null;
  offsetX = 0;
  offsetY = 0;
  snapDist = 1;
  lastFrameTime = 0;
  currentTimeStep = 0;
  options: Required<SceneOptions<Context>> = {
    container: "#container",
    verticalAlign: "center",
    horizontalAlign: "center",
    callback: null,
    file: null,
    parseColors: { lock: "#FF0000", link: "#FF0000" },
  };
  points: Point[] = [];
  sticks: Stick[] = [];
  stickLinks: Updatable[] = [];
  elementPoints: Updatable[] = [];
  statics: Static[] = [];
  updates: Updatable[] = [];
  plugins: ScenePlugin[] = [];
  quadTree = new QuadTree<{ x: number; y: number; point: Point }>();

  constructor(_options?: SceneOptions<Context>) {
    BaseScene.currentTimeStep = 0;
    this.addStatic = this.addStatic.bind(this);
    this.update = this.update.bind(this);
  }

  pause = () => this.isPlaying = false;

  unload = () => {
    this.isPlaying = false;
    for (const plugin of this.plugins) plugin.unload();
    this.points = [];
    this.sticks = [];
    this.stickLinks = [];
    this.elementPoints = [];
    this.statics = [];
    this.updates = [];
    this.plugins = [];
    this.quadTree.clear();
  };

  play = () => {
    if (this.isPlaying) return;
    this.isPlaying = true;
    this.lastFrameTime = Date.now();
    for (const point of this.points) point.forceX = point.forceY = 0;
    if (this.isLoaded) this.update();
  };

  onLoaded() {
    this.isLoaded = true;
  }

  onInit() {
    this.lastFrameTime = Date.now();
    for (const plugin of this.plugins) plugin.init(this);
    this.quadTree.clear();
    this.update();
  }

  update() {
    const now = Date.now();
    BaseScene.currentTimeStep = Math.min(now - this.lastFrameTime, 20);
    this.lastFrameTime = now;

    for (const plugin of this.plugins) plugin.update();
    for (const point of this.points) point.update();
    for (const stick of this.sticks) stick.contract();
    for (const point of this.elementPoints) point.update();
    for (const link of this.stickLinks) link.update();
    if (this.isPlaying) {
      const requestFrame = window.requestAnimFrame ?? window.requestAnimationFrame;
      requestFrame.call(window, this.update);
    }
  }

  addPoint(x: Coordinate, y: Coordinate, kind: string | null = null) {
    const px = parseFloat(String(x));
    const py = parseFloat(String(y));
    const found = this.quadTree.find({
      x: px - this.snapDist / 2, y: py - this.snapDist / 2,
      width: this.snapDist, height: this.snapDist,
    });
    if (found.length) return found[0].point;

    const point = this.createPoint(px, py, kind);
    this.quadTree.insert({ x: px, y: py, point });
    this.points.push(point);
    return point;
  }

  createPoint(x: number, y: number, kind: string | null) {
    return kind === "rubber" ? new RubberPoint(x, y) : new Point(x, y);
  }

  addLock = (_element: unknown, x: Coordinate, y: Coordinate) => this.addPoint(x, y).locked = true;

  addElementPoint(_element: unknown, _endpoint?: number, _x?: Coordinate, _y?: Coordinate): Point | void {}

  addStatic(element: Static) {
    return this.statics.push(element);
  }

  addPlugin(plugin: ScenePlugin) {
    return this.plugins.push(plugin);
  }

  isMobile() {
    return navigator.userAgent.match(/Android|iPhone|iPod|iPad/);
  }
}
