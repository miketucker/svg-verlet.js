"use strict";
(() => {
  // src/util/QuadTree.ts
  var QuadTree = class _QuadTree {
    constructor(bounds = { x: -20, y: -20, width: 2048, height: 2048 }, max_objects = 5, max_levels = 4, level = 0) {
      this.bounds = bounds;
      this.max_objects = max_objects;
      this.max_levels = max_levels;
      this.level = level;
    }
    bounds;
    max_objects;
    max_levels;
    level;
    objects = [];
    nodes = [];
    split = () => {
      const width = Math.round(this.bounds.width / 2);
      const height = Math.round(this.bounds.height / 2);
      const x = Math.round(this.bounds.x);
      const y = Math.round(this.bounds.y);
      const origins = [[x + width, y], [x, y], [x, y + height], [x + width, y + height]];
      this.nodes = origins.map(
        ([x2, y2]) => new _QuadTree({ x: x2, y: y2, width, height }, this.max_objects, this.max_levels, this.level + 1)
      );
    };
    getIndex = (rect) => {
      const midpointX = this.bounds.x + this.bounds.width / 2;
      const midpointY = this.bounds.y + this.bounds.height / 2;
      const top = rect.y < midpointY && rect.y + (rect.height ?? 0) < midpointY;
      const bottom = rect.y > midpointY;
      if (rect.x < midpointX && rect.x + (rect.width ?? 0) < midpointX) {
        if (top) return 1;
        if (bottom) return 2;
      } else if (rect.x > midpointX) {
        if (top) return 0;
        if (bottom) return 3;
      }
      return -1;
    };
    insert = (rect) => {
      if (this.nodes.length) {
        const index = this.getIndex(rect);
        if (index !== -1) {
          this.nodes[index].insert(rect);
          return;
        }
      }
      this.objects.push(rect);
      if (this.objects.length <= this.max_objects || this.level >= this.max_levels) return;
      if (!this.nodes.length) this.split();
      let i = 0;
      while (i < this.objects.length) {
        const index = this.getIndex(this.objects[i]);
        if (index === -1) {
          i++;
        } else {
          this.nodes[index].insert(this.objects.splice(i, 1)[0]);
        }
      }
    };
    find = (rect) => this.retrieve(rect).filter(
      ({ x, y }) => x >= rect.x && y >= rect.y && x < rect.x + rect.width && y < rect.y + rect.height
    );
    retrieve = (rect) => {
      if (!this.nodes.length) return this.objects;
      const index = this.getIndex(rect);
      if (index !== -1) return this.objects.concat(this.nodes[index].retrieve(rect));
      return this.objects.concat(this.nodes.flatMap((node) => node.retrieve(rect)));
    };
    clear() {
      this.objects = [];
      for (const node of this.nodes) node.clear();
      this.nodes = [];
    }
  };

  // src/verlet/Point.ts
  var Point = class {
    constructor(x, y, locked = false) {
      this.x = x;
      this.y = y;
      this.locked = locked;
      this.originalX = this.oldX = x;
      this.originalY = this.oldY = y;
    }
    x;
    y;
    locked;
    static scene = null;
    down = false;
    dead;
    warpDampen;
    oldX;
    oldY;
    originalX;
    originalY;
    forceX = 0;
    forceY = 0;
    setPos(x, y) {
      this.x = this.oldX = x;
      return this.y = this.oldY = y;
    }
    force(x, y) {
      this.forceX += x;
      return this.forceY += y;
    }
    update() {
      if (this.dead || this.down || this.locked) return null;
      const { x, y } = this;
      this.x += x - this.oldX + this.forceX;
      this.y += y - this.oldY + this.forceY;
      this.oldX = x;
      this.oldY = y;
      this.forceX = this.forceY = 0;
      return null;
    }
  };

  // src/util/General.ts
  var RAD_2_DEG = 180 / Math.PI;
  var General = class {
    static randomSeed = 1;
    static copyObject(from, to) {
      for (const key in from) {
        Object.assign(to, { [key]: from[key] });
      }
    }
    static propertyById(object, index) {
      let i = 0;
      for (const key in object) {
        if (i++ === index) return object[key];
      }
    }
    static randomFromSeed() {
      const x = Math.sin(this.randomSeed++) * 1e4;
      return x - Math.floor(x);
    }
    static randomPropery(object) {
      let count = 0;
      let result;
      for (const key in object) {
        if (Math.random() < 1 / ++count) result = key;
      }
      return result === void 0 ? void 0 : object[result];
    }
    static copyToNewObject(from) {
      const to = {};
      this.copyObject(from, to);
      return to;
    }
    static objectPropertyLength(object) {
      let count = 0;
      for (const key in object) count++;
      return count;
    }
    static randomFromArray(array) {
      return array[Math.floor(Math.random() * array.length)];
    }
    static randomFromRange(start, end) {
      return start + Math.random() * (end - start);
    }
  };

  // src/verlet/RubberPoint.ts
  var RubberPoint = class _RubberPoint extends Point {
    static maxAmp = 0.02;
    static minAmp = 5e-3;
    rubberAmplitude = General.randomFromRange(_RubberPoint.minAmp, _RubberPoint.maxAmp);
    rubberDamping = 0.1;
    rubberForceX = 0;
    rubberForceY = 0;
    update() {
      if (this.dead || this.down || this.locked) return null;
      this.rubberForceX = (this.originalX - this.x) * this.rubberAmplitude * BaseScene.currentTimeStep;
      this.rubberForceY = (this.originalY - this.y) * this.rubberAmplitude * BaseScene.currentTimeStep;
      this.x += this.rubberForceX;
      this.y += this.rubberForceY;
      return super.update();
    }
    static resetDefaults() {
      _RubberPoint.minAmp = 0.02;
      return _RubberPoint.maxAmp = 5e-3;
    }
  };

  // src/BaseScene.ts
  var BaseScene = class _BaseScene {
    static currentTimeStep = 0;
    static tick = 0;
    isLoaded = false;
    isPlaying = true;
    dom = null;
    offsetX = 0;
    offsetY = 0;
    snapDist = 1;
    lastFrameTime = 0;
    currentTimeStep = 0;
    options = {
      container: "#container",
      verticalAlign: "center",
      horizontalAlign: "center",
      callback: null,
      file: null,
      parseColors: { lock: "#FF0000", link: "#FF0000" }
    };
    points = [];
    sticks = [];
    stickLinks = [];
    elementPoints = [];
    statics = [];
    updates = [];
    plugins = [];
    quadTree = new QuadTree();
    constructor(_options) {
      _BaseScene.currentTimeStep = 0;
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
      _BaseScene.currentTimeStep = Math.min(now - this.lastFrameTime, 20);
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
    addPoint(x, y, kind = null) {
      const px = parseFloat(String(x));
      const py = parseFloat(String(y));
      const found = this.quadTree.find({
        x: px - this.snapDist / 2,
        y: py - this.snapDist / 2,
        width: this.snapDist,
        height: this.snapDist
      });
      if (found.length) return found[0].point;
      const point = this.createPoint(px, py, kind);
      this.quadTree.insert({ x: px, y: py, point });
      this.points.push(point);
      return point;
    }
    createPoint(x, y, kind) {
      return kind === "rubber" ? new RubberPoint(x, y) : new Point(x, y);
    }
    addLock = (_element, x, y) => this.addPoint(x, y).locked = true;
    addElementPoint(_element, _endpoint, _x, _y) {
    }
    addStatic(element) {
      return this.statics.push(element);
    }
    addPlugin(plugin) {
      return this.plugins.push(plugin);
    }
    isMobile() {
      return navigator.userAgent.match(/Android|iPhone|iPod|iPad/);
    }
  };

  // src/verlet/Stick.ts
  var Stick = class {
    constructor(pointa, pointb) {
      this.pointa = pointa;
      this.pointb = pointb;
      const dx = pointa.x - pointb.x;
      const dy = pointa.y - pointb.y;
      this.hypotenuse = Math.sqrt(dx * dx + dy * dy);
      const weightA = pointa.locked ? 0 : pointb.locked ? 1 : 0.5;
      const weightB = pointb.locked ? 0 : pointa.locked ? 1 : 0.5;
      this.contract = () => {
        if (!weightA && !weightB) return null;
        const dx2 = this.pointb.x - this.pointa.x;
        const dy2 = this.pointb.y - this.pointa.y;
        const length = Math.sqrt(dx2 * dx2 + dy2 * dy2);
        if (length > this.tearResist) this.torn = true;
        if (length === 0) return null;
        const difference = this.hypotenuse - length;
        const offsetX = difference * dx2 / length;
        const offsetY = difference * dy2 / length;
        if (weightA) {
          this.pointa.x -= offsetX * weightA;
          this.pointa.y -= offsetY * weightA;
        }
        if (weightB) {
          this.pointb.x += offsetX * weightB;
          this.pointb.y += offsetY * weightB;
        }
        return null;
      };
    }
    pointa;
    pointb;
    torn = false;
    tearResist = 9999;
    hypotenuse;
    contract;
  };

  // src/paperjs/Point.ts
  var Point2 = class {
    constructor(verletPoint, paperPoint) {
      this.verletPoint = verletPoint;
      this.paperPoint = paperPoint;
    }
    verletPoint;
    paperPoint;
    update() {
      this.paperPoint.x = this.verletPoint.x;
      return this.paperPoint.y = this.verletPoint.y;
    }
  };

  // src/paperjs/StickLink.ts
  var StickLink = class extends Stick {
    rotation = 0;
    link = null;
    offset = null;
    group;
    c;
    update() {
      if (!this.group || !this.c) return;
      const rotation = Math.atan2(this.pointb.y - this.pointa.y, this.pointb.x - this.pointa.x) * RAD_2_DEG;
      const delta = rotation - this.rotation;
      this.rotation = rotation;
      this.group.position = this.pointa;
      this.group.position.x -= this.c.position.x - this.pointa.x;
      this.group.position.y -= this.c.position.y - this.pointa.y;
      this.group.rotate(delta, this.pointa);
    }
    setLink(link) {
      this.group = new paper.Group();
      this.c = new paper.Group();
      this.c.position = this.pointa;
      this.link = link;
      this.group.addChild(link);
      this.group.addChild(this.c);
      link.position.x += 1;
      return link.position.y += 1;
    }
  };

  // src/paperjs/Scene.ts
  var Scene = class extends BaseScene {
    settings;
    elements = {};
    canvas;
    project;
    view;
    width;
    height;
    constructor(file, options = {}) {
      super();
      this.settings = {
        width: options.width ?? $(window).width(),
        height: options.height ?? $(window).height(),
        container: "#container",
        fullscreen: options.width == null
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
      const tree = new QuadTree();
      for (let i = 0; i < 500; i++) {
        const x = Math.random() * 1e3;
        const y = Math.random() * 1e3;
        const obj = new paper.Path.Circle(new paper.Point(x, y), 2);
        obj.fillColor = "red";
        tree.insert({ x, y, width: 1, height: 1, obj });
      }
      const search = { x: Math.random() * 500, y: Math.random() * 500, width: 10, height: 10 };
      const rectangle = new paper.Path.Rectangle(
        new paper.Point(search.x, search.y),
        new paper.Size(search.width, search.height)
      );
      rectangle.strokeColor = "red";
      const found = new Set(tree.find(search));
      for (const entry of tree.retrieve(search)) entry.obj.fillColor = found.has(entry) ? "green" : "blue";
      this.view.draw();
    }
    onLoadedSVG(data) {
      const element = this.findSvg(data);
      if (!element) return;
      this.onLoaded();
      const svg = this.project.importSVG(element);
      const groups = new Map(svg.children.map((child) => [child.name, child]));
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
    findSvg(data) {
      const document2 = typeof data === "string" ? new DOMParser().parseFromString(data, "image/svg+xml") : data;
      return document2.querySelector("svg");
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
    addElementPoint = (segment) => {
      const point = this.addPoint(segment.point.x, segment.point.y);
      this.elementPoints.push(new Point2(point, segment.point));
      return point;
    };
    addStick(element, remove = false) {
      const segments = element.segments;
      if (element.type !== "path" || !segments || segments.length < 2) return;
      const [a, b] = segments;
      const p1 = remove ? this.addPoint(a.point.x, a.point.y) : this.addElementPoint(a);
      const p2 = remove ? this.addPoint(b.point.x, b.point.y) : this.addElementPoint(b);
      return this.sticks.push(new Stick(p1, p2));
    }
    addLink(element) {
      const segments = element.segments;
      if (element.type !== "path" || !segments || segments.length < 2) return;
      const [a, b] = segments;
      const p1 = this.addPoint(a.point.x, a.point.y);
      const p2 = this.addPoint(b.point.x, b.point.y);
      const link = p2.x < p1.x ? new StickLink(p2, p1) : new StickLink(p1, p2);
      this.sticks.push(link);
      this.stickLinks.push(link);
      const name = element.name.split("Link")[1];
      const target = this.statics.find((item) => item.name === name);
      if (target) link.setLink(target);
    }
    update() {
      super.update();
      this.view.draw();
    }
    onResize = () => {
      this.canvas.width = window.innerWidth;
      this.canvas.height = window.innerHeight;
    };
  };

  // src/util/Color.ts
  var Color = class {
    static hexToRgb(color) {
      const values = typeof color === "string" ? color.match(/\w\w/g) ?? [] : color;
      return [Number("0x" + values[0]), Number("0x" + values[1]), Number("0x" + values[2])];
    }
    static componentToHex(component) {
      return component.toString(16).padStart(2, "0");
    }
    static rgbToHex(r, g, b) {
      return "#" + this.componentToHex(r) + this.componentToHex(g) + this.componentToHex(b);
    }
    static hsvToHex(hue, saturation, value) {
      const { h, s, v } = typeof hue === "object" ? hue : { h: hue, s: saturation, v: value };
      const index = Math.floor(h * 6);
      const f = h * 6 - index;
      const p2 = v * (1 - s);
      const q = v * (1 - f * s);
      const t = v * (1 - (1 - f) * s);
      const sectors = [[v, t, p2], [q, v, p2], [p2, v, t], [p2, q, v], [t, p2, v], [v, p2, q]];
      const [r, g, b] = sectors[index % 6] ?? [NaN, NaN, NaN];
      return this.rgbToHex(Math.floor(r * 255), Math.floor(g * 255), Math.floor(b * 255));
    }
  };

  // src/examples/ColorPaperScene.ts
  var ColorPaperScene = class extends Scene {
    bgColor;
    fgColor;
    highlightColor;
    paletteSettings = { defaultBg: "#FFFFFF", defaultFg: "#CCCCCC" };
    onLoadedSVG(data) {
      const svg = this.findSvg(data);
      if (!svg) return;
      this.assignPalette(svg);
      super.onLoadedSVG(svg.ownerDocument);
    }
    assignPalette(svg) {
      const isLight = Math.random() > 0.5;
      if (isLight) General.randomSeed = Date.now() * 0.5;
      const fgHue = Math.random();
      const bgHue = (fgHue + Math.random() * 0.5 + 0.25) % 1;
      if (isLight) {
        this.bgColor = Color.hsvToHex(bgHue, 0.15, 0.75);
        const fgSat = Math.random() * 0.5 + 0.5;
        const fgVal = 0.4 + Math.random() * 0.2;
        this.fgColor = Color.hsvToHex(fgHue, fgSat, fgVal);
        this.highlightColor = Color.hsvToHex(fgHue, fgSat, Math.min(fgVal + 0.5, 1));
      } else {
        this.bgColor = Color.hsvToHex(bgHue, 0.15 + Math.random() * 0.4, 0.1 + Math.random() * 0.1);
        const fgSat = Math.random() * 0.1 + 0.3;
        const fgVal = 0.2 + Math.random() * 0.2;
        this.highlightColor = Color.hsvToHex(fgHue, fgSat, fgVal);
        this.fgColor = Color.hsvToHex(fgHue, fgSat + 0.5, Math.min(fgVal + 0.8, 1));
      }
      $("html, body").css("background-color", this.bgColor);
      for (const element of svg.querySelectorAll("line, rect, circle, polygon, polyline, path")) {
        if (element.hasAttribute("stroke")) element.setAttribute("stroke", this.fgColor);
        const fill = element.getAttribute("fill");
        if (fill === this.paletteSettings.defaultBg) element.setAttribute("fill", this.bgColor);
        else if (fill === this.paletteSettings.defaultFg) element.setAttribute("fill", this.highlightColor);
      }
    }
  };

  // src/svg/Path.ts
  var Path = class {
    constructor(svg, points, closed = false) {
      this.svg = svg;
      this.points = points;
      this.closed = closed;
    }
    svg;
    points;
    closed;
    ab = 0;
    update() {
      const coordinates = this.points.map(({ x, y }) => x + "," + y);
      this.svg.setAttribute("d", "M" + coordinates.join("L") + (this.closed ? "Z" : ""));
    }
  };

  // src/svg/Point.ts
  var Point3 = class {
    constructor(svg, ab, point) {
      this.svg = svg;
      this.ab = ab;
      this.point = point;
    }
    svg;
    ab;
    point;
    lastValX = 0;
    lastValY = 0;
    update() {
      const endpoint = this.ab === 1 ? 1 : 2;
      this.svg.setAttribute("x" + endpoint, String(this.point.x));
      this.svg.setAttribute("y" + endpoint, String(this.point.y));
      this.lastValX = this.point.x;
      return this.lastValY = this.point.y;
    }
  };

  // src/svg/PolyLine.ts
  var PolyLine = class {
    constructor(svg, points) {
      this.svg = svg;
      this.points = points;
    }
    svg;
    points;
    ab = 0;
    update() {
      let coordinates = "";
      for (const point of this.points) coordinates += point.x + "," + point.y + " ";
      this.svg.setAttribute("points", coordinates);
    }
  };

  // src/svg/StickLink.ts
  var StickLink2 = class extends Stick {
    rotation = 0;
    link = null;
    update() {
      const rotation = Math.atan2(this.pointb.y - this.pointa.y, this.pointb.x - this.pointa.x) * RAD_2_DEG;
      const x = Math.round(this.pointa.x * 10) / 10;
      const y = Math.round(this.pointa.y * 10) / 10;
      this.link?.setAttribute("transform", `translate(${x},${y}) rotate(${rotation})`);
    }
    setLink(link) {
      this.link = link;
      this.offsetChildren(link);
    }
    offsetChildren = (target) => {
      for (const child of target.children) {
        child.setAttribute("transform", `translate(${-this.pointa.x}, ${-this.pointa.y})`);
      }
    };
    offsetPolygon = (target) => {
      let coordinates = "";
      for (const pair of (target.getAttribute("points") ?? "").split(" ")) {
        const [x, y] = pair.split(",");
        if (y !== void 0) coordinates += Number(x) - this.pointa.x + "," + (Number(y) - this.pointa.y) + " ";
      }
      target.setAttribute("points", coordinates);
    };
  };

  // src/svg/Scene.ts
  var Scene2 = class extends BaseScene {
    container;
    svg;
    onLoadCallback;
    constructor(options = {}) {
      super();
      this.options = { ...this.options, ...options };
      this.onLoadCallback = this.options.callback;
      this.container = $(this.options.container);
      this.onLoaded = this.onLoaded.bind(this);
      if (this.options.file) this.container.load(this.options.file, this.onLoaded);
      else setTimeout(this.onLoaded, 1);
      setTimeout(() => window.scrollTo(0, 1), 0);
    }
    onLoaded() {
      const svg = this.container.find("svg")[0];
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
    verticalAlign(place) {
      if (place === "center") this.offsetY += $(this.svg).height() * -0.5;
      if (place === "top") this.offsetY = 0;
      this.updateFrameOffset();
    }
    horizontalAlign(place) {
      if (place === "center") this.offsetX += $(this.svg).width() * -0.5;
      if (place === "left") this.offsetX = 0;
      this.updateFrameOffset();
    }
    updateFrameOffset() {
      return $(this.svg).css("marginLeft", this.offsetX).css("marginTop", this.offsetY);
    }
    offsetFrame(x, y) {
      this.offsetX += x;
      this.offsetY += y;
      return this.updateFrameOffset();
    }
    setSize(width, height) {
      this.svg.setAttribute("width", String(width));
      this.svg.setAttribute("height", String(height));
      this.svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    }
    parseByGroups = () => {
      const elements = (selector) => this.svg.querySelectorAll(selector);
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
    makeInvisible(element) {
      element.setAttribute("fill", "rgba(0,0,0,0)");
    }
    parseByColors = () => {
      for (const child of this.svg.children) this.parseGroup(child);
    };
    parseGroup = (group) => {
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
    addLink = (element) => {
      const a = this.addPoint(element.getAttribute("x1"), element.getAttribute("y1"));
      const b = this.addPoint(element.getAttribute("x2"), element.getAttribute("y2"));
      const link = b.x < a.x ? new StickLink2(b, a) : new StickLink2(a, b);
      this.sticks.push(link);
      this.stickLinks.push(link);
      const name = element.id.split("Link")[1];
      const target = this.statics.find((item) => item.id === name);
      if (target) link.setLink(target);
      element.remove();
    };
    addElementPoint = (element, endpoint, x, y) => {
      const point = this.addPoint(x, y);
      this.elementPoints.push(new Point3(element, endpoint, point));
      return point;
    };
    addHiddenStick = (element) => this.addSvgStick(element, true);
    // Only paths made up of straight line segments participate in the simulation.
    addPathStick = (path, skipStick = false, kind = null) => {
      const data = path.getAttribute("d") ?? "";
      const tokens = data.match(/[a-zA-Z]|[+-]?(?:\d*\.\d+|\d+\.?)(?:e[+-]?\d+)?/gi) ?? [];
      if (!/^[mM]$/.test(tokens[0] ?? "")) return;
      const coordinates = [];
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
        if (!/^[mMlL]$/.test(command) || coordinates.length && /^[mM]$/.test(command)) return;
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
      const points = coordinates.map(([x2, y2]) => this.addPoint(x2, y2, kind));
      if (!skipStick) {
        for (let i2 = 1; i2 < points.length; i2++) this.addUniqueStick(points[i2 - 1], points[i2]);
        if (closed) this.addUniqueStick(points[points.length - 1], points[0]);
      }
      this.elementPoints.push(new Path(path, points, closed));
    };
    addPolyStick = (polyline, skipStick = false, kind = null, remove = false) => {
      const coordinates = (polyline.getAttribute("points") ?? "").trim().split(/[\s,]+/);
      const points = [];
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
    addUniqueStick(a, b) {
      if (a === b || this.sticks.some(
        (stick) => stick.pointa === a && stick.pointb === b || stick.pointa === b && stick.pointb === a
      )) return false;
      this.sticks.push(new Stick(a, b));
      return true;
    }
    addSvgStick = (segment, remove = false, skipStick = false, kind = null) => {
      const a = this.addPoint(segment.getAttribute("x1"), segment.getAttribute("y1"), kind);
      const b = this.addPoint(segment.getAttribute("x2"), segment.getAttribute("y2"), kind);
      if (skipStick || this.addUniqueStick(a, b)) {
        this.elementPoints.push(new Point3(segment, 1, a), new Point3(segment, 2, b));
      }
      if (remove) segment.remove();
    };
  };

  // src/examples/ColorSvgScene.ts
  var ColorSvgScene = class extends Scene2 {
    settings = {
      defaultBgColor: "#FFFFFF",
      defaultFgColor: "#666666",
      defaultHighlightColor: "#CCCCCC",
      defaultSecondaryColor: "#999999"
    };
    isLight;
    bgColor;
    fgColor;
    highlightColor;
    secondaryColor;
    constructor(options) {
      super(options);
      this.generatePalette();
    }
    onLoaded() {
      super.onLoaded();
      if (this.svg) this.assignPalette();
    }
    generatePalette() {
      this.isLight = Math.random() > 0.5;
      General.randomSeed = Date.now() * (this.isLight ? 1e-3 : 0.5);
      const fgHue = General.randomFromSeed();
      const bgHue = (fgHue + Math.random() * 0.5 + 0.25) % 1;
      if (this.isLight) {
        const fgSat = Math.random() * 0.5 + 0.5;
        const fgVal = 0.5 + Math.random() * 0.2;
        this.bgColor = Color.hsvToHex(bgHue, Math.random() * 0.1, 0.8);
        this.fgColor = Color.hsvToHex(fgHue, fgSat, fgVal);
        const highlightVal = Math.min(fgVal + 0.5, 1);
        this.highlightColor = Color.hsvToHex(fgHue, fgSat, highlightVal);
        const secSat = Math.min(fgVal + Math.random() * 0.4, 1);
        this.secondaryColor = Color.hsvToHex((fgHue + 0.1) % 1, secSat, highlightVal);
      } else {
        this.bgColor = Color.hsvToHex(bgHue, 0.15 + Math.random() * 0.2, 0.1 + Math.random() * 0.1);
        const fgSat = Math.random() * 0.5 + 0.3;
        const fgVal = 0.7 + Math.random() * 0.3;
        this.fgColor = Color.hsvToHex(fgHue, fgSat, fgVal);
        this.highlightColor = Color.hsvToHex(fgHue, fgSat, Math.min(fgVal - 0.4, 1));
        const secSat = Math.min(fgSat + Math.random() * 0.4, 1);
        this.secondaryColor = Color.hsvToHex((fgHue + 0.2) % 1, secSat, fgVal);
      }
      return this.secondaryColor;
    }
    assignPalette() {
      const palette = /* @__PURE__ */ new Map([
        [this.settings.defaultFgColor, this.fgColor],
        [this.settings.defaultBgColor, this.bgColor],
        [this.settings.defaultHighlightColor, this.highlightColor],
        [this.settings.defaultSecondaryColor, this.secondaryColor]
      ]);
      for (const element of this.svg.querySelectorAll("line, rect, circle, polygon, polyline, path")) {
        for (const attribute of ["stroke", "fill"]) {
          const color = palette.get(element.getAttribute(attribute) ?? "");
          if (color !== void 0) element.setAttribute(attribute, color);
        }
      }
    }
  };

  // src/examples/GenerativeSvgScene.ts
  var GenerativeSvgScene = class extends ColorSvgScene {
    onLoaded() {
      const svg = this.container.find("svg")[0];
      if (!svg) return;
      this.svg = svg;
      this.addNewElements();
      super.onLoaded();
    }
    addNewElements = () => {
      const verletGroup = this.svg.querySelector("#Verlets");
      const lockGroup = this.svg.querySelector("#Locks");
      const windGroup = this.svg.querySelector("#Wind");
      const lines = verletGroup?.querySelectorAll("line");
      const lock = lockGroup?.querySelector("circle");
      const wind = windGroup?.querySelector("circle");
      if (!verletGroup || !lockGroup || !windGroup || !lines?.length || !lock || !wind) return;
      const ringCount = 4;
      const ringSpacing = 60;
      const sizePadding = 100;
      const radius = ringCount * ringSpacing + sizePadding;
      this.setSize(radius * 2, radius * 2);
      const windOffsetX = this.coordinate(wind, "cx") - this.coordinate(lock, "cx");
      const windOffsetY = this.coordinate(wind, "cy") - this.coordinate(lock, "cy");
      const baseLineX = this.coordinate(lines[0], "x1");
      const baseLineY = this.coordinate(lines[0], "y1");
      for (let ring = 0; ring <= ringCount; ring++) {
        const count = ring * 4 + 1;
        const distance = ring * ringSpacing;
        for (let i = 0; i < count; i++) {
          const angle = 2 * Math.PI * i / count;
          const x = radius + Math.cos(angle) * distance;
          const y = radius + Math.sin(angle) * distance;
          const newLock = lock.cloneNode(true);
          const newWind = wind.cloneNode(true);
          this.assignCirclePosition(newLock, x, y);
          this.assignCirclePosition(newWind, x + windOffsetX, y + windOffsetY);
          lockGroup.append(newLock);
          windGroup.append(newWind);
          for (const line of lines) {
            const clone = line.cloneNode(true);
            this.offsetLinePosition(clone, x - baseLineX, y - baseLineY);
            verletGroup.append(clone);
          }
        }
      }
      for (const line of lines) line.remove();
      wind.remove();
      lock.remove();
    };
    assignCirclePosition(circle, x, y) {
      circle.setAttribute("cx", String(x));
      circle.setAttribute("cy", String(y));
    }
    offsetLinePosition(line, offsetX, offsetY) {
      for (const attribute of ["x1", "x2"]) {
        line.setAttribute(attribute, String(this.coordinate(line, attribute) + offsetX));
      }
      for (const attribute of ["y1", "y2"]) {
        line.setAttribute(attribute, String(this.coordinate(line, attribute) + offsetY));
      }
    }
    coordinate(element, attribute) {
      return parseFloat(element.getAttribute(attribute) ?? "");
    }
  };

  // src/plugins/BasePlugin.ts
  var BasePlugin = class {
    scene;
    init(scene) {
      this.scene = scene;
    }
    update() {
    }
    unload() {
    }
  };

  // src/plugins/Gravity.ts
  var Gravity = class extends BasePlugin {
    constructor(y, x, useMobileTilt = true) {
      super();
      this.useMobileTilt = useMobileTilt;
      this.y = y ?? 0.02;
      this.x = x ?? 0;
    }
    useMobileTilt;
    points = [];
    mobileAmplitude = 0.1;
    x;
    y;
    init = (scene) => {
      super.init(scene);
      this.points = scene.points.filter((point) => !point.locked);
      if (this.useMobileTilt && scene.isMobile()) {
        const mobileY = -this.mobileAmplitude * this.y;
        const mobileX = this.x === 0 ? -mobileY : this.mobileAmplitude * this.x;
        window.ondevicemotion = (event) => {
          const acceleration = event.accelerationIncludingGravity;
          if (acceleration?.x != null && acceleration.y != null) {
            this.x = acceleration.x * mobileX;
            this.y = acceleration.y * mobileY;
          }
        };
      }
    };
    update = () => {
      const timeStep = BaseScene.currentTimeStep;
      for (const point of this.points) point.force(this.x * timeStep, this.y * timeStep);
    };
  };

  // src/plugins/MousePull.ts
  var MousePull = class extends BasePlugin {
    static offsetX = 0;
    static offsetY = 0;
    offsetX = 0;
    offsetY = 0;
    mouse = { x: -9999, y: -9999, down: 0 };
    svg = null;
    dom = null;
    points = [];
    strength;
    downStrength;
    constructor(strength, mouseDownStrength) {
      super();
      this.strength = strength ?? 4e-3;
      this.downStrength = mouseDownStrength ?? 0.01;
    }
    init(scene) {
      super.init(scene);
      this.dom = scene.dom;
      this.mouse.down = 0;
      this.points = scene.points.filter((point) => !point.locked);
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
    onMouseMove = (event) => {
      this.onResize();
      this.mouse.x = event.pageX - this.offsetX;
      this.mouse.y = event.pageY - this.offsetY;
    };
    onTouchMove = (event) => {
      const touch = event.touches[0];
      if (!touch) return null;
      this.onResize();
      this.mouse.x = touch.pageX - this.offsetX;
      this.mouse.y = touch.pageY - this.offsetY;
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
        if (dx * dx + dy * dy < 1e4) point.force(dx * amount, dy * amount);
      }
    };
  };

  // src/util/ImprovedNoise.ts
  var permutation = [
    151,
    160,
    137,
    91,
    90,
    15,
    131,
    13,
    201,
    95,
    96,
    53,
    194,
    233,
    7,
    225,
    140,
    36,
    103,
    30,
    69,
    142,
    8,
    99,
    37,
    240,
    21,
    10,
    23,
    190,
    6,
    148,
    247,
    120,
    234,
    75,
    0,
    26,
    197,
    62,
    94,
    252,
    219,
    203,
    117,
    35,
    11,
    32,
    57,
    177,
    33,
    88,
    237,
    149,
    56,
    87,
    174,
    20,
    125,
    136,
    171,
    168,
    68,
    175,
    74,
    165,
    71,
    134,
    139,
    48,
    27,
    166,
    77,
    146,
    158,
    231,
    83,
    111,
    229,
    122,
    60,
    211,
    133,
    230,
    220,
    105,
    92,
    41,
    55,
    46,
    245,
    40,
    244,
    102,
    143,
    54,
    65,
    25,
    63,
    161,
    1,
    216,
    80,
    73,
    209,
    76,
    132,
    187,
    208,
    89,
    18,
    169,
    200,
    196,
    135,
    130,
    116,
    188,
    159,
    86,
    164,
    100,
    109,
    198,
    173,
    186,
    3,
    64,
    52,
    217,
    226,
    250,
    124,
    123,
    5,
    202,
    38,
    147,
    118,
    126,
    255,
    82,
    85,
    212,
    207,
    206,
    59,
    227,
    47,
    16,
    58,
    17,
    182,
    189,
    28,
    42,
    223,
    183,
    170,
    213,
    119,
    248,
    152,
    2,
    44,
    154,
    163,
    70,
    221,
    153,
    101,
    155,
    167,
    43,
    172,
    9,
    129,
    22,
    39,
    253,
    19,
    98,
    108,
    110,
    79,
    113,
    224,
    232,
    178,
    185,
    112,
    104,
    218,
    246,
    97,
    228,
    251,
    34,
    242,
    193,
    238,
    210,
    144,
    12,
    191,
    179,
    162,
    241,
    81,
    51,
    145,
    235,
    249,
    14,
    239,
    107,
    49,
    192,
    214,
    31,
    181,
    199,
    106,
    157,
    184,
    84,
    204,
    176,
    115,
    121,
    50,
    45,
    127,
    4,
    150,
    254,
    138,
    236,
    205,
    93,
    222,
    114,
    67,
    29,
    24,
    72,
    243,
    141,
    128,
    195,
    78,
    66,
    215,
    61,
    156,
    180
  ];
  var p = permutation.concat(permutation);
  function fade(t) {
    return t * t * t * (t * (t * 6 - 15) + 10);
  }
  function lerp(t, a, b) {
    return a + t * (b - a);
  }
  function grad(hash, x, y, z) {
    const h = hash & 15;
    const u = h < 8 ? x : y;
    const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
    return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
  }
  var ImprovedNoise = class {
    noise(x, y, z) {
      const floorX = ~~x;
      const floorY = ~~y;
      const floorZ = ~~z;
      const X = floorX & 255;
      const Y = floorY & 255;
      const Z = floorZ & 255;
      x -= floorX;
      y -= floorY;
      z -= floorZ;
      const u = fade(x);
      const v = fade(y);
      const w = fade(z);
      const a = p[X] + Y;
      const aa = p[a] + Z;
      const ab = p[a + 1] + Z;
      const b = p[X + 1] + Y;
      const ba = p[b] + Z;
      const bb = p[b + 1] + Z;
      return lerp(
        w,
        lerp(
          v,
          lerp(u, grad(p[aa], x, y, z), grad(p[ba], x - 1, y, z)),
          lerp(u, grad(p[ab], x, y - 1, z), grad(p[bb], x - 1, y - 1, z))
        ),
        lerp(
          v,
          lerp(u, grad(p[aa + 1], x, y, z - 1), grad(p[ba + 1], x - 1, y, z - 1)),
          lerp(u, grad(p[ab + 1], x, y - 1, z - 1), grad(p[bb + 1], x - 1, y - 1, z - 1))
        )
      );
    }
  };
  var improvedNoise = new ImprovedNoise();

  // src/plugins/NoiseWarp.ts
  var NoiseWarp = class extends BasePlugin {
    speed = 0.01;
    zoom = 2e-3;
    strength = 0.1;
    offsetX = 1;
    offsetY = 1;
    offsetZ = 2;
    skip = 0;
    init(scene) {
      super.init(scene);
      for (const point of scene.points) {
        point.warpDampen = Math.max(improvedNoise.noise(point.x * 0.1, point.y * 0.1, 1) * 0.2 + 0.1, 0.01);
      }
    }
    update() {
      if (!this.scene) return;
      for (const point of this.scene.points) {
        const damping = point.warpDampen;
        if (damping === void 0) continue;
        const y = point.y * this.zoom + this.offsetY;
        const noiseX = improvedNoise.noise(point.x * this.zoom + this.offsetX, y, this.offsetZ);
        point.x += (point.originalX + noiseX * this.strength - point.x) * damping;
        const noiseY = improvedNoise.noise(point.x * this.zoom + 1 + this.offsetX, y, this.offsetZ);
        point.y += (point.originalY + noiseY * this.strength - point.y) * damping;
      }
      this.offsetZ += this.speed;
      for (const point of this.scene.elementPoints) point.update();
    }
  };

  // src/plugins/StatWrapper.ts
  var StatWrapper = class extends BasePlugin {
    stats;
    init(scene) {
      super.init(scene);
      this.stats = new Stats();
      this.stats.domElement.setAttribute("style", "position:fixed; top: 0; left: 0;");
      document.body.appendChild(this.stats.domElement);
    }
    update = () => {
      this.stats.begin();
      this.stats.end();
    };
  };

  // src/plugins/Wind.ts
  var Wind = class extends BasePlugin {
    constructor(useSvgPoints = false) {
      super();
      this.useSvgPoints = useSvgPoints;
    }
    useSvgPoints;
    speed = 0.01;
    zoom = 2e-3;
    strength = 0.1;
    windPoints = [];
    offsetX = 1;
    offsetY = 1;
    id = "instance" + Math.floor(Math.random() * 1e4);
    offsetZ = Math.random() * 100;
    skip = 0;
    init(scene) {
      super.init(scene);
      this.windPoints = [];
      if (this.useSvgPoints) {
        for (const element of scene.dom?.querySelectorAll('[id^="Wind"] :is(circle,ellipse)') ?? []) {
          this.windPoints.push(scene.addPoint(element.getAttribute("cx"), element.getAttribute("cy")));
          element.remove();
        }
      } else {
        this.windPoints = scene.points.filter((point) => !point.locked);
      }
    }
    update() {
      const strength = BaseScene.currentTimeStep * this.strength;
      for (const point of this.windPoints) {
        const x = point.x * this.zoom + this.offsetX;
        const y = point.y * this.zoom + this.offsetY;
        point.force(
          improvedNoise.noise(x, y, this.offsetZ) * strength,
          improvedNoise.noise(x + 1, y, this.offsetZ) * strength
        );
      }
      this.offsetZ += this.speed;
    }
  };

  // src/browser.ts
  window.requestAnimFrame = window.requestAnimationFrame ?? window.webkitRequestAnimationFrame ?? window.mozRequestAnimationFrame ?? window.oRequestAnimationFrame ?? window.msRequestAnimationFrame ?? ((callback) => window.setTimeout(() => callback(performance.now()), 1e3 / 60));
  Object.assign(window, {
    BaseScene,
    RAD_2_DEG,
    improvedNoise,
    examples: { ColorPaperScene, ColorSvgScene, GenerativeSvgScene },
    paperjs: { Point: Point2, Scene, StickLink },
    plugins: { BasePlugin, Gravity, MousePull, NoiseWarp, StatWrapper, Wind },
    svg: { Path, Point: Point3, PolyLine, Scene: Scene2, StickLink: StickLink2 },
    util: { Color, General, ImprovedNoise, QuadTree },
    verlet: { Point, RubberPoint, Stick }
  });
})();
