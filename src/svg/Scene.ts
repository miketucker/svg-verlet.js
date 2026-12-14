import { BaseScene, type Coordinate, type Updatable, type SceneOptions as BaseSceneOptions } from "../BaseScene";
import { Stick } from "../verlet/Stick";
import { Path } from "./Path";
import { Point } from "./Point";
import { PolyLine } from "./PolyLine";
import { StickLink } from "./StickLink";
import type { Point as VerletPoint } from "../verlet/Point";

export type SceneOptions = BaseSceneOptions<Scene>;

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SoftBody {
  element: Element;
  points: VerletPoint[];
}

export class Scene extends BaseScene<Element, Scene> {
  container: JQueryCollection<Element>;
  svg!: SVGSVGElement;
  onLoadCallback: SceneOptions["callback"];
  softBodies: SoftBody[] = [];
  /** The SVG line drawn for each stick, so a torn stick can take its line with it. */
  stickElements = new Map<Stick, { element: Element; updaters: Updatable[] }>();
  /** With fillWindow: the original artboard, which stays in view. */
  contentBox: Box | null = null;
  /** With fillWindow: window edges to keep the artboard clear of, such as a side panel. */
  fillInset = { top: 0, right: 0, bottom: 0, left: 0 };
  /** With fillWindow: where the artboard sits in the free area. */
  fillAlign: { x: "left" | "center" | "right"; y: "top" | "center" | "bottom" } = { x: "center", y: "center" };
  /** While true, window resizes leave the SVG alone (for example while it is laid out for print). */
  holdFit = false;
  /** With fillWindow: called with the new viewBox each time the SVG is refitted. */
  onFit: ((viewBox: Box) => void) | null = null;

  constructor(options: SceneOptions = {}) {
    super();
    this.options = { ...this.options, ...options };
    this.onLoadCallback = this.options.callback;
    this.container = $(this.options.container);
    this.onLoaded = this.onLoaded.bind(this);
    if (this.options.file) this.container.load(this.options.file, this.onLoaded);
    else setTimeout(this.onLoaded, 1);

    setTimeout(() => window.scrollTo(0, 1), 0);

    const unloadBase = this.unload;
    this.unload = () => {
      window.removeEventListener("resize", this.fitToWindow);
      unloadBase();
    };
  }

  override onLoaded() {
    const svg = this.container.find("svg")[0] as SVGSVGElement | undefined;
    if (!svg || this.isUnloaded) return;
    super.onLoaded();
    this.dom = this.svg = svg;
    svg.dispatchEvent(new Event("OnSceneFileLoaded", { bubbles: true, cancelable: true }));
    $(svg).hide().fadeIn();
    this.parseByGroups();
    if (this.options.fillWindow) {
      this.container.css("position", "fixed").css("left", 0).css("top", 0);
      this.fitToWindow();
      window.addEventListener("resize", this.fitToWindow);
    } else {
      this.verticalAlign(this.options.verticalAlign);
      this.horizontalAlign(this.options.horizontalAlign);
    }
    svg.dispatchEvent(new Event("onSceneLoaded", { bubbles: true, cancelable: true }));
    this.onLoadCallback?.();
    this.onInit();
  }

  /**
   * Sizes the SVG to the window and widens its viewBox around the original artboard, so
   * the artwork keeps its coordinates (and the physics is untouched) while the canvas grows.
   */
  fitToWindow = () => {
    if (this.holdFit) return;
    this.fitToArea(window.innerWidth, window.innerHeight, this.fillInset, false);
  };

  /**
   * Sizes the SVG to width x height and centres the artboard in the part not covered by the
   * inset, scaling it down to fit, and up as well when grow is true (as on a printed page).
   */
  fitToArea(width: number, height: number, inset = { top: 0, right: 0, bottom: 0, left: 0 }, grow = false) {
    const svg = this.svg;
    if (!svg) return;
    if (!this.contentBox) {
      const viewBox = svg.viewBox.baseVal;
      this.contentBox = viewBox?.width
        ? { x: viewBox.x, y: viewBox.y, width: viewBox.width, height: viewBox.height }
        : {
          x: 0,
          y: 0,
          width: parseFloat(svg.getAttribute("width") ?? "") || window.innerWidth,
          height: parseFloat(svg.getAttribute("height") ?? "") || window.innerHeight,
        };
    }
    const content = this.contentBox;
    const { top, right, bottom, left } = inset;
    const areaWidth = Math.max(1, width - left - right);
    const areaHeight = Math.max(1, height - top - bottom);
    const fit = Math.min(areaWidth / content.width, areaHeight / content.height);
    const scale = grow ? fit : Math.min(1, fit);
    const spareX = areaWidth / scale - content.width;
    const spareY = areaHeight / scale - content.height;
    const shareX = { left: 0, center: 0.5, right: 1 }[this.fillAlign.x];
    const shareY = { top: 0, center: 0.5, bottom: 1 }[this.fillAlign.y];
    const viewBox = {
      x: content.x - left / scale - spareX * shareX,
      y: content.y - top / scale - spareY * shareY,
      width: width / scale,
      height: height / scale,
    };
    svg.setAttribute("viewBox", `${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`);
    svg.setAttribute("width", String(width));
    svg.setAttribute("height", String(height));
    svg.style.display = "block";
    this.offsetX = this.offsetY = 0;
    this.updateFrameOffset();
    this.onFit?.(viewBox);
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
    for (const element of elements('[id^="Rigid"] > *')) this.addRigid(element);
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
    for (const element of elements('[id^="SoftBodies"] :is(polygon,polyline)')) this.addSoftBody(element);
  };

  /**
   * One rigid piece from a Rigid group: a line, polyline, polygon or path (or a <g> of them) whose
   * points all move as one. Its lines are drawn and solved as sticks too. data-stiffness on the
   * element (0 to 1, default 1) makes it springy instead of rigid.
   */
  addRigid = (element: Element) => {
    const parts = element.localName === "g" ? [...element.querySelectorAll("line, polyline, polygon, path")] : [element];
    this.collecting = new Set();
    for (const part of parts) {
      if (part.localName === "line") this.addSvgStick(part);
      else if (part.localName === "path") this.addPathStick(part);
      else this.addPolyStick(part);
    }
    const points = [...this.collecting];
    this.collecting = null;
    const stiffness = parseFloat(element.getAttribute("data-stiffness") ?? "1");
    if (points.length > 1) this.addShape(points, Number.isFinite(stiffness) ? stiffness : 1);
  };

  /**
   * A closed outline that keeps its shape: the edges are rigid sticks and every pair of corners
   * is joined by a hidden brace. data-stiffness (0 to 1, default 0.1) sets how hard the braces push back.
   */
  addSoftBody = (element: Element) => {
    const coordinates = (element.getAttribute("points") ?? "").trim().split(/[\s,]+/).map(Number);
    const points: VerletPoint[] = [];
    for (let i = 0; i + 1 < coordinates.length; i += 2) {
      if (Number.isFinite(coordinates[i]) && Number.isFinite(coordinates[i + 1])) {
        points.push(this.addPoint(coordinates[i], coordinates[i + 1]));
      }
    }
    if (points.length < 3) return;

    const stiffness = parseFloat(element.getAttribute("data-stiffness") ?? "0.1");
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        const edge = j === i + 1 || (i === 0 && j === points.length - 1);
        const stick = this.addUniqueStick(points[i], points[j]);
        if (stick && !edge) stick.stiffness = stiffness;
      }
    }
    this.elementPoints.push(new PolyLine(element, points));
    this.softBodies.push({ element, points });
  };

  override onStickTorn(stick: Stick) {
    const drawn = this.stickElements.get(stick);
    if (!drawn) return;
    this.stickElements.delete(stick);
    drawn.element.remove();
    this.elementPoints = this.elementPoints.filter(updater => !drawn.updaters.includes(updater));
  }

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

    const split = !skipStick || kind === "rubber" ? this.subdivide(coordinates, closed) : coordinates;
    const points = split.map(([x, y]) => this.addPoint(x, y, kind));
    if (!skipStick) {
      for (let i = 1; i < points.length; i++) this.addUniqueStick(points[i - 1], points[i]);
      if (closed) this.addUniqueStick(points[points.length - 1], points[0]);
    }
    this.elementPoints.push(new Path(path, points, closed));
  };

  addPolyStick = (polyline: Element, skipStick = false, kind: string | null = null, remove = false) => {
    const numbers = (polyline.getAttribute("points") ?? "").trim().split(/[\s,]+/);
    const coordinates: [number, number][] = [];
    for (let i = 0; i + 1 < numbers.length; i += 2) {
      const x = parseFloat(numbers[i]);
      const y = parseFloat(numbers[i + 1]);
      if (Number.isFinite(x) && Number.isFinite(y)) coordinates.push([x, y]);
    }
    const points: VerletPoint[] = [];
    // Shapes that only ride on other points (Points groups) are left whole: new vertices there would hang loose.
    const split = !skipStick || kind === "rubber" ? this.subdivide(coordinates, polyline.localName === "polygon") : coordinates;
    for (const [x, y] of split) {
      const point = this.addPoint(x, y, kind);
      if (!skipStick && points.length) this.addUniqueStick(points[points.length - 1], point);
      points.push(point);
    }
    if (remove) polyline.remove();
    else this.elementPoints.push(new PolyLine(polyline, points));
  };

  /**
   * Adds evenly spaced vertices so each segment is split into options.subdivisions pieces.
   * A closed shape's last vertex also gets split from its first.
   */
  subdivide(coordinates: [number, number][], closed = false) {
    const pieces = Math.max(1, Math.round(this.options.subdivisions));
    if (pieces === 1 || coordinates.length < 2) return coordinates;
    const result: [number, number][] = [];
    const count = closed ? coordinates.length : coordinates.length - 1;
    for (let i = 0; i < count; i++) {
      const [ax, ay] = coordinates[i];
      const [bx, by] = coordinates[(i + 1) % coordinates.length];
      for (let step = 0; step < pieces; step++) result.push([ax + (bx - ax) * step / pieces, ay + (by - ay) * step / pieces]);
    }
    if (!closed) result.push(coordinates[coordinates.length - 1]);
    return result;
  }

  // Which points each point is already joined to, so duplicate sticks are found without a search.
  private joined = new Map<VerletPoint, Set<VerletPoint>>();

  addUniqueStick(a: VerletPoint, b: VerletPoint) {
    if (a === b || this.joined.get(a)?.has(b)) return null;
    const stick = new Stick(a, b);
    this.sticks.push(stick);
    for (const [from, to] of [[a, b], [b, a]]) {
      const set = this.joined.get(from) ?? new Set<VerletPoint>();
      set.add(to);
      this.joined.set(from, set);
    }
    return stick;
  }

  addSvgStick = (segment: Element, remove = false, skipStick = false, kind: string | null = null) => {
    if (this.options.subdivisions > 1 && !remove && (!skipStick || kind === "rubber")) {
      const polyline = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
      for (const attribute of segment.attributes) {
        if (!/^[xy][12]$/.test(attribute.name)) polyline.setAttribute(attribute.name, attribute.value);
      }
      polyline.setAttribute("points", ["x1", "y1", "x2", "y2"].map(name => segment.getAttribute(name) ?? "0").join(" "));
      segment.replaceWith(polyline);
      this.addPolyStick(polyline, skipStick, kind);
      return;
    }
    const a = this.addPoint(segment.getAttribute("x1"), segment.getAttribute("y1"), kind);
    const b = this.addPoint(segment.getAttribute("x2"), segment.getAttribute("y2"), kind);
    const stick = skipStick ? null : this.addUniqueStick(a, b);
    if (skipStick || stick) {
      const updaters = [new Point(segment, 1, a), new Point(segment, 2, b)];
      this.elementPoints.push(...updaters);
      if (stick && !remove) this.stickElements.set(stick, { element: segment, updaters });
    }
    if (remove) segment.remove();
  };
}
