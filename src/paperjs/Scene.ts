import { BaseScene } from "../BaseScene";
import { QuadTree } from "../util/QuadTree";
import { Stick } from "../verlet/Stick";
import { Point } from "./Point";
import { StickLink } from "./StickLink";

export interface PaperSceneOptions {
  width?: number | null;
  height?: number | null;
}

interface PaperElements {
  verlets?: PaperItem;
  locks?: PaperItem;
  winds?: PaperItem;
  statics?: PaperItem;
  links?: PaperItem;
  hiddenVerlets?: PaperItem;
}

export class Scene extends BaseScene<PaperItem> {
  settings: { width: number; height: number; container: string; fullscreen: boolean };
  elements: PaperElements = {};
  canvas: HTMLCanvasElement;
  project: PaperProject;
  view: PaperView;
  width: number;
  height: number;

  constructor(file: string, options: PaperSceneOptions = {}) {
    super();
    this.settings = {
      width: options.width ?? $(window).width(),
      height: options.height ?? $(window).height(),
      container: "#container",
      fullscreen: options.width == null,
    };
    this.width = this.settings.width;
    this.height = this.settings.height;
    this.dom = this.canvas = document.createElement("canvas");
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    $(this.settings.container)[0]?.append(this.canvas);

    paper.setup(this.canvas);
    this.project = paper.project;
    this.view = paper.view;
    this.onLoadedSVG = this.onLoadedSVG.bind(this);
    $.get(file, this.onLoadedSVG);
    if (this.settings.fullscreen) window.addEventListener("resize", this.onResize);
  }

  quadTest() {
    const tree = new QuadTree<{ x: number; y: number; width: number; height: number; obj: PaperItem }>();
    for (let i = 0; i < 500; i++) {
      const x = Math.random() * 1000;
      const y = Math.random() * 1000;
      const obj = new paper.Path.Circle(new paper.Point(x, y), 2);
      obj.fillColor = "red";
      tree.insert({ x, y, width: 1, height: 1, obj });
    }

    const search = { x: Math.random() * 500, y: Math.random() * 500, width: 10, height: 10 };
    const rectangle = new paper.Path.Rectangle(
      new paper.Point(search.x, search.y), new paper.Size(search.width, search.height),
    );
    rectangle.strokeColor = "red";
    const found = new Set(tree.find(search));
    for (const entry of tree.retrieve(search)) entry.obj.fillColor = found.has(entry) ? "green" : "blue";
    this.view.draw();
  }

  onLoadedSVG(data: string | Document) {
    const element = this.findSvg(data);
    if (!element) return;
    this.onLoaded();
    const svg = this.project.importSVG(element);
    const groups = new Map(svg.children.map(child => [child.name, child]));
    this.elements.statics = groups.get("Statics");
    this.elements.links = groups.get("Links");
    this.elements.locks = groups.get("Locks");
    this.elements.winds = groups.get("Wind");
    this.elements.verlets = groups.get("Verlets");
    this.elements.hiddenVerlets = groups.get("HiddenVerlets");

    this.view.draw();
    this.initElements();
    this.onInit();
  }

  protected findSvg(data: string | Document) {
    const document = typeof data === "string" ? new DOMParser().parseFromString(data, "image/svg+xml") : data;
    return document.querySelector("svg");
  }

  initElements() {
    for (const element of this.elements.locks?.children.slice() ?? []) {
      this.addLock(element, element.position.x, element.position.y);
      element.remove();
    }
    for (const element of this.elements.statics?.children ?? []) this.addStatic(element);
    for (const element of this.elements.verlets?.children ?? []) this.addStick(element);
    for (const element of this.elements.hiddenVerlets?.children.slice() ?? []) {
      this.addStick(element, true);
      element.remove();
    }
    for (const element of this.elements.links?.children.slice() ?? []) {
      this.addLink(element);
      element.remove();
    }
  }

  override addElementPoint = (segment: PaperSegment) => {
    const point = this.addPoint(segment.point.x, segment.point.y);
    this.elementPoints.push(new Point(point, segment.point));
    return point;
  };

  addStick(element: PaperItem, remove = false) {
    const segments = element.segments;
    if (element.type !== "path" || !segments || segments.length < 2) return;
    const [a, b] = segments;
    const p1 = remove ? this.addPoint(a.point.x, a.point.y) : this.addElementPoint(a);
    const p2 = remove ? this.addPoint(b.point.x, b.point.y) : this.addElementPoint(b);
    return this.sticks.push(new Stick(p1, p2));
  }

  addLink(element: PaperItem) {
    const segments = element.segments;
    if (element.type !== "path" || !segments || segments.length < 2) return;
    const [a, b] = segments;
    const p1 = this.addPoint(a.point.x, a.point.y);
    const p2 = this.addPoint(b.point.x, b.point.y);
    const link = p2.x < p1.x ? new StickLink(p2, p1) : new StickLink(p1, p2);
    this.sticks.push(link);
    this.stickLinks.push(link);
    const name = element.name.split("Link")[1];
    const target = this.statics.find(item => item.name === name);
    if (target) link.setLink(target);
  }

  override update() {
    super.update();
    this.view.draw();
  }

  onResize = () => {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
  };
}
