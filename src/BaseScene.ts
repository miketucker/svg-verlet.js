import { QuadTree } from "./util/QuadTree";
import { Point } from "./verlet/Point";
import { RubberPoint } from "./verlet/RubberPoint";
import { Shape } from "./verlet/Shape";
import type { Stick } from "./verlet/Stick";

export interface Updatable {
  update(): void;
}

export type Coordinate = number | string | null | undefined;

export interface ScenePlugin extends Updatable {
  init(scene: BaseScene): void;
  unload(): void;
  /** Optional: runs each frame after the sticks are solved, before anything is drawn. */
  afterConstraints?(): void;
}

export interface SceneOptions<Context = never> {
  container?: string;
  verticalAlign?: string;
  horizontalAlign?: string;
  callback?: ((this: Context) => void) | null;
  file?: string | null;
  parseColors?: { lock: string; link: string };
  /** Solver passes per frame. More passes make cloth and chains stretch less. */
  constraintIterations?: number;
  /** Velocity kept per frame by every point (see Point.friction). */
  friction?: number;
  /** A stick tears once stretched past this multiple of its rest length. 0 never tears. */
  tearFactor?: number;
  /**
   * Grow the SVG to cover the browser window, keeping the drawing centred (and scaled down if
   * it would not fit), so nothing is clipped at the edge of the original artboard.
   */
  fillWindow?: boolean;
  /**
   * Split every drawn segment into this many pieces when the SVG is parsed (1 keeps them whole).
   * More pieces bend more smoothly and ripple in finer detail. Lines become polylines to show them.
   * Shapes in Points groups, which only follow other points, are left whole.
   */
  subdivisions?: number;
}

export class BaseScene<Static = unknown, Context = never> {
  static currentTimeStep = 0;
  static tick = 0;

  isLoaded = false;
  /** Set by unload; a scene that is unloaded before its SVG arrives never starts. */
  isUnloaded = false;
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
    constraintIterations: 1,
    friction: 1,
    tearFactor: 0,
    fillWindow: false,
    subdivisions: 1,
  };
  points: Point[] = [];
  sticks: Stick[] = [];
  /** Groups of points held to their drawn shape: rigid at stiffness 1, springy below. */
  shapes: Shape[] = [];
  /** While set, every point added or found by addPoint is also put here (to gather a shape's points). */
  collecting: Set<Point> | null = null;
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
    this.isUnloaded = true;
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
    for (const point of this.points) point.friction = this.options.friction;
    if (this.options.tearFactor > 0) {
      for (const stick of this.sticks) stick.tearResist = stick.hypotenuse * this.options.tearFactor;
    }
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
    const iterations = Math.max(1, this.options.constraintIterations);
    for (let i = 0; i < iterations; i++) {
      for (const stick of this.sticks) stick.contract();
      for (const shape of this.shapes) shape.solve();
    }
    for (const plugin of this.plugins) plugin.afterConstraints?.();
    if (this.sticks.some(stick => stick.torn)) this.removeTornSticks();
    for (const point of this.elementPoints) point.update();
    for (const link of this.stickLinks) link.update();
    if (this.isPlaying) {
      const requestFrame = window.requestAnimFrame ?? window.requestAnimationFrame;
      requestFrame.call(window, this.update);
    }
  }

  /** Sets how much velocity points keep each frame, now and for points added later. */
  setFriction(friction: number) {
    this.options.friction = friction;
    for (const point of this.points) point.friction = friction;
  }

  /** Sets every stick to tear at this multiple of its rest length; 0 makes them unbreakable. */
  setTearFactor(factor: number) {
    this.options.tearFactor = factor;
    for (const stick of this.sticks) stick.tearResist = factor > 0 ? stick.hypotenuse * factor : Infinity;
  }

  removeTornSticks() {
    const torn = this.sticks.filter(stick => stick.torn);
    this.sticks = this.sticks.filter(stick => !stick.torn);
    for (const stick of torn) this.onStickTorn(stick);
  }

  /** Called once for each stick that tears, after it leaves the simulation. */
  onStickTorn(_stick: Stick) {}

  addPoint(x: Coordinate, y: Coordinate, kind: string | null = null) {
    const px = parseFloat(String(x));
    const py = parseFloat(String(y));
    const found = this.quadTree.find({
      x: px - this.snapDist / 2, y: py - this.snapDist / 2,
      width: this.snapDist, height: this.snapDist,
    });
    if (found.length) {
      this.collecting?.add(found[0].point);
      return found[0].point;
    }

    const point = this.createPoint(px, py, kind);
    this.quadTree.insert({ x: px, y: py, point });
    this.points.push(point);
    this.collecting?.add(point);
    return point;
  }

  /**
   * Holds these points to their current shape, moving and turning together. stiffness 1 is
   * rigid; lower values flex and spring back. The shape is solved on every constraint pass.
   */
  addShape(points: Point[], stiffness = 1) {
    const shape = new Shape([...new Set(points)], stiffness);
    this.shapes.push(shape);
    return shape;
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
