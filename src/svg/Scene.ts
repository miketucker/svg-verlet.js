import { BaseScene, type Coordinate, type SceneOptions as BaseSceneOptions } from "../BaseScene";
import { Stick } from "../verlet/Stick";
import { Path } from "./Path";
import { Point } from "./Point";
import { PolyLine } from "./PolyLine";
import { StickLink } from "./StickLink";
import type { Point as VerletPoint } from "../verlet/Point";

export type SceneOptions = BaseSceneOptions<Scene>;

export class Scene extends BaseScene<Element, Scene> {
  container: JQueryCollection<Element>;
  svg!: SVGSVGElement;
  onLoadCallback: SceneOptions["callback"];

  constructor(options: SceneOptions = {}) {
    super();
    this.options = { ...this.options, ...options };
    this.onLoadCallback = this.options.callback;
    this.container = $(this.options.container);
    this.onLoaded = this.onLoaded.bind(this);
    if (this.options.file) this.container.load(this.options.file, this.onLoaded);
    else setTimeout(this.onLoaded, 1);

    setTimeout(() => window.scrollTo(0, 1), 0);
  }

  override onLoaded() {
    const svg = this.container.find("svg")[0] as SVGSVGElement | undefined;
    if (!svg) return;
    super.onLoaded();
    this.dom = this.svg = svg;
    svg.dispatchEvent(new Event("OnSceneFileLoaded", { bubbles: true, cancelable: true }));
    $(svg).hide().fadeIn();
    this.parseByGroups();
    this.verticalAlign(this.options.verticalAlign);
    this.horizontalAlign(this.options.horizontalAlign);
    svg.dispatchEvent(new Event("onSceneLoaded", { bubbles: true, cancelable: true }));
    this.onLoadCallback?.();
    this.onInit();
  }

  verticalAlign(place: string) {
    if (place === "center") this.offsetY += $(this.svg).height() * -0.5;
    if (place === "top") this.offsetY = 0;
    this.updateFrameOffset();
  }

  horizontalAlign(place: string) {
    if (place === "center") this.offsetX += $(this.svg).width() * -0.5;
    if (place === "left") this.offsetX = 0;
    this.updateFrameOffset();
  }

  updateFrameOffset() {
    return $(this.svg).css("marginLeft", this.offsetX).css("marginTop", this.offsetY);
  }

  offsetFrame(x: number, y: number) {
    this.offsetX += x;
    this.offsetY += y;
    return this.updateFrameOffset();
  }

  setSize(width: number | string, height: number | string) {
    this.svg.setAttribute("width", String(width));
    this.svg.setAttribute("height", String(height));
    this.svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  }

  parseByGroups = () => {
    const elements = (selector: string) => this.svg.querySelectorAll(selector);
    for (const element of elements('[id^="Statics"] g')) this.addStatic(element);
    for (const element of elements('[id^="Locks"] :is(circle,ellipse)')) {
      this.addLock(element, element.getAttribute("cx"), element.getAttribute("cy"));
      element.remove();
    }
    for (const element of elements('[id^="Hit"]')) this.makeInvisible(element);
    for (const element of elements('[id^="HiddenVerlets"] line')) this.addSvgStick(element, true);
    for (const element of elements('[id^="HiddenVerlets"] polyline')) this.addPolyStick(element, false, null, true);
    for (const element of elements('[id^="Verlets"] polyline')) this.addPolyStick(element);
    for (const element of elements('[id^="Verlets"] line')) this.addSvgStick(element);
    for (const element of elements('[id^="Points"] polyline')) this.addPolyStick(element, true);
    for (const element of elements('[id^="Points"] line')) this.addSvgStick(element, false, true);
    for (const element of elements('[id^="Points"] path')) this.addPathStick(element, true);
    for (const element of elements('[id^="RubberPoints"] :is(polyline,polygon)')) this.addPolyStick(element, true, "rubber");
    for (const element of elements('[id^="RubberPoints"] line')) this.addSvgStick(element, false, true, "rubber");
    for (const element of elements('[id^="RubberPoints"] path')) this.addPathStick(element, true, "rubber");
    for (const element of elements('[id^="Links"] line')) this.addLink(element);
  };

  makeInvisible(element: Element) {
    element.setAttribute("fill", "rgba(0,0,0,0)");
  }

  parseByColors = () => {
    for (const child of this.svg.children) this.parseGroup(child);
  };

  parseGroup = (group: Element) => {
    for (const element of group.children) {
      switch (element.localName) {
        case "g":
          if (element.id) this.addStatic(element);
          this.parseGroup(element);
          break;
        case "circle":
          if (element.getAttribute("fill") === this.options.parseColors.lock) {
            this.addLock(element, element.getAttribute("cx"), element.getAttribute("cy"));
          }
          break;
        case "line":
          if (element.getAttribute("stroke") === this.options.parseColors.link) this.addLink(element);
          else this.addSvgStick(element);
          break;
      }
    }
  };

  addLink = (element: Element) => {
    const a = this.addPoint(element.getAttribute("x1"), element.getAttribute("y1"));
    const b = this.addPoint(element.getAttribute("x2"), element.getAttribute("y2"));
    const link = b.x < a.x ? new StickLink(b, a) : new StickLink(a, b);
    this.sticks.push(link);
    this.stickLinks.push(link);

    const name = element.id.split("Link")[1];
    const target = this.statics.find(item => item.id === name);
    if (target) link.setLink(target);
    element.remove();
  };

  override addElementPoint = (element: Element, endpoint: number, x: Coordinate, y: Coordinate) => {
    const point = this.addPoint(x, y);
    this.elementPoints.push(new Point(element, endpoint, point));
    return point;
  };

  addHiddenStick = (element: Element) => this.addSvgStick(element, true);

  // Only paths made up of straight line segments participate in the simulation.
  addPathStick = (path: Element, skipStick = false, kind: string | null = null) => {
    const data = path.getAttribute("d") ?? "";
    const tokens = data.match(/[a-zA-Z]|[+-]?(?:\d*\.\d+|\d+\.?)(?:e[+-]?\d+)?/gi) ?? [];
    if (!/^[mM]$/.test(tokens[0] ?? "")) return;

    const coordinates: [number, number][] = [];
    let command = tokens[0] ?? "";
    let x = 0;
    let y = 0;
    let closed = false;
    let i = 1;
    while (i < tokens.length) {
      if (/^[a-z]$/i.test(tokens[i])) command = tokens[i++];
      if (/^[zZ]$/.test(command) && i === tokens.length) {
        closed = true;
        break;
      }
      if (!/^[mMlL]$/.test(command) || (coordinates.length && /^[mM]$/.test(command))) return;
      const nextX = Number(tokens[i++]);
      const nextY = Number(tokens[i++]);
      if (!Number.isFinite(nextX) || !Number.isFinite(nextY)) return;
      x = command === command.toLowerCase() ? x + nextX : nextX;
      y = command === command.toLowerCase() ? y + nextY : nextY;
      coordinates.push([x, y]);
      if (command === "m") command = "l";
      if (command === "M") command = "L";
    }
    if (coordinates.length < 2) return;

    const points = coordinates.map(([x, y]) => this.addPoint(x, y, kind));
    if (!skipStick) {
      for (let i = 1; i < points.length; i++) this.addUniqueStick(points[i - 1], points[i]);
      if (closed) this.addUniqueStick(points[points.length - 1], points[0]);
    }
    this.elementPoints.push(new Path(path, points, closed));
  };

  addPolyStick = (polyline: Element, skipStick = false, kind: string | null = null, remove = false) => {
    const coordinates = (polyline.getAttribute("points") ?? "").trim().split(/[\s,]+/);
    const points: VerletPoint[] = [];
    for (let i = 0; i + 1 < coordinates.length; i += 2) {
      const x = parseFloat(coordinates[i]);
      const y = parseFloat(coordinates[i + 1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const point = this.addPoint(x, y, kind);
      if (!skipStick && points.length) this.addUniqueStick(points[points.length - 1], point);
      points.push(point);
    }
    if (remove) polyline.remove();
    else this.elementPoints.push(new PolyLine(polyline, points));
  };

  addUniqueStick(a: VerletPoint, b: VerletPoint) {
    if (a === b || this.sticks.some(stick =>
      (stick.pointa === a && stick.pointb === b) || (stick.pointa === b && stick.pointb === a),
    )) return false;
    this.sticks.push(new Stick(a, b));
    return true;
  }

  addSvgStick = (segment: Element, remove = false, skipStick = false, kind: string | null = null) => {
    const a = this.addPoint(segment.getAttribute("x1"), segment.getAttribute("y1"), kind);
    const b = this.addPoint(segment.getAttribute("x2"), segment.getAttribute("y2"), kind);
    if (skipStick || this.addUniqueStick(a, b)) {
      this.elementPoints.push(new Point(segment, 1, a), new Point(segment, 2, b));
    }
    if (remove) segment.remove();
  };
}
