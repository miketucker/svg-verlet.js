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
    /** Share of last frame's velocity kept each frame: 1 never slows, lower values settle faster. */
    friction = 1;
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
      this.x += (x - this.oldX) * this.friction + this.forceX;
      this.y += (y - this.oldY) * this.friction + this.forceY;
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
    /** Converts a client (viewport) position into the SVG's own user coordinates. */
    static svgPoint(svg, clientX, clientY) {
      const matrix = svg.getScreenCTM();
      if (!matrix) return { x: clientX, y: clientY };
      const point = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
      return { x: point.x, y: point.y };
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

  // src/verlet/Shape.ts
  var Shape = class _Shape {
    constructor(points, stiffness = 1) {
      this.points = points;
      this.stiffness = stiffness;
      this.rest = points.map((point) => [point.x, point.y]);
    }
    points;
    stiffness;
    /** Where each point sat when the shape was made. */
    rest;
    /** 0 to 1: how far the shape turns back toward its original angle. 0 lets it turn freely. */
    upright = 0;
    static pinnedWeight = 1e3;
    solve() {
      const { points, rest } = this;
      const count = points.length;
      if (count < 2) return;
      let total = 0;
      let cx = 0;
      let cy = 0;
      let rx = 0;
      let ry = 0;
      const weights = points.map((point) => point.locked || point.down ? _Shape.pinnedWeight : 1);
      for (let i = 0; i < count; i++) {
        const weight = weights[i];
        total += weight;
        cx += points[i].x * weight;
        cy += points[i].y * weight;
        rx += rest[i][0] * weight;
        ry += rest[i][1] * weight;
      }
      cx /= total;
      cy /= total;
      rx /= total;
      ry /= total;
      let dot = 0;
      let cross = 0;
      for (let i = 0; i < count; i++) {
        const qx = rest[i][0] - rx;
        const qy = rest[i][1] - ry;
        const px = points[i].x - cx;
        const py = points[i].y - cy;
        dot += (qx * px + qy * py) * weights[i];
        cross += (qx * py - qy * px) * weights[i];
      }
      const angle = Math.atan2(cross, dot) * (1 - this.upright);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const k = this.stiffness;
      for (let i = 0; i < count; i++) {
        const point = points[i];
        if (point.locked || point.down) continue;
        const qx = rest[i][0] - rx;
        const qy = rest[i][1] - ry;
        point.x += (cx + qx * cos - qy * sin - point.x) * k;
        point.y += (cy + qx * sin + qy * cos - point.y) * k;
      }
    }
  };

  // src/BaseScene.ts
  var BaseScene = class _BaseScene {
    static currentTimeStep = 0;
    static tick = 0;
    isLoaded = false;
    /** Set by unload; a scene that is unloaded before its SVG arrives never starts. */
    isUnloaded = false;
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
      parseColors: { lock: "#FF0000", link: "#FF0000" },
      constraintIterations: 1,
      friction: 1,
      tearFactor: 0,
      fillWindow: false,
      subdivisions: 1
    };
    points = [];
    sticks = [];
    /** Groups of points held to their drawn shape: rigid at stiffness 1, springy below. */
    shapes = [];
    /** While set, every point added or found by addPoint is also put here (to gather a shape's points). */
    collecting = null;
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
      _BaseScene.currentTimeStep = Math.min(now - this.lastFrameTime, 20);
      this.lastFrameTime = now;
      for (const plugin of this.plugins) plugin.update();
      for (const point of this.points) point.update();
      const iterations = Math.max(1, this.options.constraintIterations);
      for (let i = 0; i < iterations; i++) {
        for (const stick of this.sticks) stick.contract();
        for (const shape of this.shapes) shape.solve();
      }
      for (const plugin of this.plugins) plugin.afterConstraints?.();
      if (this.sticks.some((stick) => stick.torn)) this.removeTornSticks();
      for (const point of this.elementPoints) point.update();
      for (const link of this.stickLinks) link.update();
      if (this.isPlaying) {
        const requestFrame = window.requestAnimFrame ?? window.requestAnimationFrame;
        requestFrame.call(window, this.update);
      }
    }
    /** Sets how much velocity points keep each frame, now and for points added later. */
    setFriction(friction) {
      this.options.friction = friction;
      for (const point of this.points) point.friction = friction;
    }
    /** Sets every stick to tear at this multiple of its rest length; 0 makes them unbreakable. */
    setTearFactor(factor) {
      this.options.tearFactor = factor;
      for (const stick of this.sticks) stick.tearResist = factor > 0 ? stick.hypotenuse * factor : Infinity;
    }
    removeTornSticks() {
      const torn = this.sticks.filter((stick) => stick.torn);
      this.sticks = this.sticks.filter((stick) => !stick.torn);
      for (const stick of torn) this.onStickTorn(stick);
    }
    /** Called once for each stick that tears, after it leaves the simulation. */
    onStickTorn(_stick) {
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
    addShape(points, stiffness = 1) {
      const shape = new Shape([...new Set(points)], stiffness);
      this.shapes.push(shape);
      return shape;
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
        if (this.torn || !weightA && !weightB) return null;
        const dx2 = this.pointb.x - this.pointa.x;
        const dy2 = this.pointb.y - this.pointa.y;
        const length = Math.sqrt(dx2 * dx2 + dy2 * dy2);
        if (length > this.tearResist) {
          this.torn = true;
          return null;
        }
        if (length === 0) return null;
        const difference = (this.hypotenuse - length) * this.stiffness;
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
    /** Fraction of the length error corrected per pass: 1 is rigid, lower values are springy. */
    stiffness = 1;
    hypotenuse;
    contract;
    /** Whether the segment p1-p2 crosses this stick. */
    intersects(x1, y1, x2, y2) {
      const { x: x3, y: y3 } = this.pointa;
      const { x: x4, y: y4 } = this.pointb;
      const denominator = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3);
      if (denominator === 0) return false;
      const t = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / denominator;
      const u = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / denominator;
      return t >= 0 && t <= 1 && u >= 0 && u <= 1;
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
  var Point2 = class {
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
  var StickLink = class extends Stick {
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
  var Scene = class extends BaseScene {
    container;
    svg;
    onLoadCallback;
    softBodies = [];
    /** The SVG line drawn for each stick, so a torn stick can take its line with it. */
    stickElements = /* @__PURE__ */ new Map();
    /** With fillWindow: the original artboard, which stays in view. */
    contentBox = null;
    /** With fillWindow: window edges to keep the artboard clear of, such as a side panel. */
    fillInset = { top: 0, right: 0, bottom: 0, left: 0 };
    /** With fillWindow: where the artboard sits in the free area. */
    fillAlign = { x: "center", y: "center" };
    /** While true, window resizes leave the SVG alone (for example while it is laid out for print). */
    holdFit = false;
    /** With fillWindow: called with the new viewBox each time the SVG is refitted. */
    onFit = null;
    constructor(options = {}) {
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
    onLoaded() {
      const svg = this.container.find("svg")[0];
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
    fitToArea(width, height, inset = { top: 0, right: 0, bottom: 0, left: 0 }, grow = false) {
      const svg = this.svg;
      if (!svg) return;
      if (!this.contentBox) {
        const viewBox2 = svg.viewBox.baseVal;
        this.contentBox = viewBox2?.width ? { x: viewBox2.x, y: viewBox2.y, width: viewBox2.width, height: viewBox2.height } : {
          x: 0,
          y: 0,
          width: parseFloat(svg.getAttribute("width") ?? "") || window.innerWidth,
          height: parseFloat(svg.getAttribute("height") ?? "") || window.innerHeight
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
        height: height / scale
      };
      svg.setAttribute("viewBox", `${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`);
      svg.setAttribute("width", String(width));
      svg.setAttribute("height", String(height));
      svg.style.display = "block";
      this.offsetX = this.offsetY = 0;
      this.updateFrameOffset();
      this.onFit?.(viewBox);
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
    addRigid = (element) => {
      const parts = element.localName === "g" ? [...element.querySelectorAll("line, polyline, polygon, path")] : [element];
      this.collecting = /* @__PURE__ */ new Set();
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
    addSoftBody = (element) => {
      const coordinates = (element.getAttribute("points") ?? "").trim().split(/[\s,]+/).map(Number);
      const points = [];
      for (let i = 0; i + 1 < coordinates.length; i += 2) {
        if (Number.isFinite(coordinates[i]) && Number.isFinite(coordinates[i + 1])) {
          points.push(this.addPoint(coordinates[i], coordinates[i + 1]));
        }
      }
      if (points.length < 3) return;
      const stiffness = parseFloat(element.getAttribute("data-stiffness") ?? "0.1");
      for (let i = 0; i < points.length; i++) {
        for (let j = i + 1; j < points.length; j++) {
          const edge = j === i + 1 || i === 0 && j === points.length - 1;
          const stick = this.addUniqueStick(points[i], points[j]);
          if (stick && !edge) stick.stiffness = stiffness;
        }
      }
      this.elementPoints.push(new PolyLine(element, points));
      this.softBodies.push({ element, points });
    };
    onStickTorn(stick) {
      const drawn = this.stickElements.get(stick);
      if (!drawn) return;
      this.stickElements.delete(stick);
      drawn.element.remove();
      this.elementPoints = this.elementPoints.filter((updater) => !drawn.updaters.includes(updater));
    }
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
      const link = b.x < a.x ? new StickLink(b, a) : new StickLink(a, b);
      this.sticks.push(link);
      this.stickLinks.push(link);
      const name = element.id.split("Link")[1];
      const target = this.statics.find((item) => item.id === name);
      if (target) link.setLink(target);
      element.remove();
    };
    addElementPoint = (element, endpoint, x, y) => {
      const point = this.addPoint(x, y);
      this.elementPoints.push(new Point2(element, endpoint, point));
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
      const split = !skipStick || kind === "rubber" ? this.subdivide(coordinates, closed) : coordinates;
      const points = split.map(([x2, y2]) => this.addPoint(x2, y2, kind));
      if (!skipStick) {
        for (let i2 = 1; i2 < points.length; i2++) this.addUniqueStick(points[i2 - 1], points[i2]);
        if (closed) this.addUniqueStick(points[points.length - 1], points[0]);
      }
      this.elementPoints.push(new Path(path, points, closed));
    };
    addPolyStick = (polyline, skipStick = false, kind = null, remove = false) => {
      const numbers = (polyline.getAttribute("points") ?? "").trim().split(/[\s,]+/);
      const coordinates = [];
      for (let i = 0; i + 1 < numbers.length; i += 2) {
        const x = parseFloat(numbers[i]);
        const y = parseFloat(numbers[i + 1]);
        if (Number.isFinite(x) && Number.isFinite(y)) coordinates.push([x, y]);
      }
      const points = [];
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
    subdivide(coordinates, closed = false) {
      const pieces = Math.max(1, Math.round(this.options.subdivisions));
      if (pieces === 1 || coordinates.length < 2) return coordinates;
      const result = [];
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
    joined = /* @__PURE__ */ new Map();
    addUniqueStick(a, b) {
      if (a === b || this.joined.get(a)?.has(b)) return null;
      const stick = new Stick(a, b);
      this.sticks.push(stick);
      for (const [from, to] of [[a, b], [b, a]]) {
        const set = this.joined.get(from) ?? /* @__PURE__ */ new Set();
        set.add(to);
        this.joined.set(from, set);
      }
      return stick;
    }
    addSvgStick = (segment, remove = false, skipStick = false, kind = null) => {
      if (this.options.subdivisions > 1 && !remove && (!skipStick || kind === "rubber")) {
        const polyline = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
        for (const attribute of segment.attributes) {
          if (!/^[xy][12]$/.test(attribute.name)) polyline.setAttribute(attribute.name, attribute.value);
        }
        polyline.setAttribute("points", ["x1", "y1", "x2", "y2"].map((name) => segment.getAttribute(name) ?? "0").join(" "));
        segment.replaceWith(polyline);
        this.addPolyStick(polyline, skipStick, kind);
        return;
      }
      const a = this.addPoint(segment.getAttribute("x1"), segment.getAttribute("y1"), kind);
      const b = this.addPoint(segment.getAttribute("x2"), segment.getAttribute("y2"), kind);
      const stick = skipStick ? null : this.addUniqueStick(a, b);
      if (skipStick || stick) {
        const updaters = [new Point2(segment, 1, a), new Point2(segment, 2, b)];
        this.elementPoints.push(...updaters);
        if (stick && !remove) this.stickElements.set(stick, { element: segment, updaters });
      }
      if (remove) segment.remove();
    };
  };

  // src/examples/ClothScene.ts
  var SVG_NS = "http://www.w3.org/2000/svg";
  var DEFAULTS = {
    pattern: "square",
    clothWidth: 525,
    clothHeight: 315,
    density: 35,
    attach: "rod",
    pins: 6,
    top: 40,
    shades: 6
  };
  var ClothScene = class _ClothScene extends Scene {
    cloth;
    shadeOf = /* @__PURE__ */ new WeakMap();
    /**
     * Milliseconds the cloth hangs before it can tear. A cloth pinned at only a corner or two
     * swings down hard as it starts, and would otherwise rip at its pins before anyone touches it.
     */
    settleTime = 1500;
    armed = false;
    constructor(options = {}) {
      super({ constraintIterations: 5, friction: 0.99, tearFactor: 2.6, ...options });
      this.cloth = { ...DEFAULTS, ...options };
    }
    onLoaded() {
      const svg = this.container.find("svg")[0];
      if (!svg || this.isUnloaded) return;
      this.svg = svg;
      this.weave(svg);
      super.onLoaded();
    }
    /** Threads (pairs of points) and the candidates for pinning along the top, left to right. */
    pattern() {
      const { pattern, clothWidth: width, clothHeight: height, density } = this.cloth;
      const across = Math.max(2, Math.round(density));
      const spacing = width / across;
      if (pattern === "web") {
        const radius = Math.min(width, height) / 2;
        const spokes = Math.max(6, Math.round(across * 0.6));
        const rings = Math.max(2, Math.round(radius / spacing));
        const center = [0, radius];
        const at2 = (ring, spoke) => {
          const angle = -Math.PI / 2 + 2 * Math.PI * spoke / spokes;
          const distance = radius * ring / rings;
          return [Math.cos(angle) * distance, radius + Math.sin(angle) * distance];
        };
        const threads2 = [];
        for (let spoke = 0; spoke < spokes; spoke++) {
          threads2.push([center, at2(1, spoke)]);
          for (let ring = 1; ring <= rings; ring++) {
            if (ring < rings) threads2.push([at2(ring, spoke), at2(ring + 1, spoke)]);
            threads2.push([at2(ring, spoke), at2(ring, (spoke + 1) % spokes)]);
          }
        }
        const top2 = Array.from({ length: spokes }, (_, spoke) => at2(rings, spoke)).filter(([, y]) => y < radius * 0.6).sort((a, b) => a[0] - b[0]);
        return { threads: threads2, top: top2 };
      }
      if (pattern === "triangle") {
        const rowHeight = spacing * Math.sqrt(3) / 2;
        const rows2 = Math.max(2, Math.round(height / rowHeight) + 1);
        const at2 = (row, column) => [-width / 2 + column * spacing + (row % 2 ? spacing / 2 : 0), row * rowHeight];
        const count = (row) => row % 2 ? across : across + 1;
        const threads2 = [];
        for (let row = 0; row < rows2; row++) {
          for (let column = 0; column < count(row); column++) {
            if (column + 1 < count(row)) threads2.push([at2(row, column), at2(row, column + 1)]);
            if (row + 1 >= rows2) continue;
            const below = row % 2 ? [column, column + 1] : [column - 1, column];
            for (const next of below) {
              if (next >= 0 && next < count(row + 1)) threads2.push([at2(row, column), at2(row + 1, next)]);
            }
          }
        }
        return { threads: threads2, top: Array.from({ length: count(0) }, (_, column) => at2(0, column)) };
      }
      const rows = Math.max(1, Math.round(height / spacing));
      const at = (row, column) => [-width / 2 + column * spacing, row * spacing];
      const top = Array.from({ length: across + 1 }, (_, column) => at(0, column));
      const threads = [];
      for (let row = 0; row <= rows; row++) {
        for (let column = 0; column <= across; column++) {
          if (column < across) threads.push([at(row, column), at(row, column + 1)]);
          if (row < rows) threads.push([at(row, column), at(row + 1, column)]);
        }
      }
      if (pattern !== "patchwork") return { threads, top };
      const seams = /* @__PURE__ */ new Set();
      const seam = (a, b) => seams.add(_ClothScene.key(a, b));
      const taken = /* @__PURE__ */ new Set();
      for (let row = 0; row < rows; row++) {
        for (let column = 0; column < across; column++) {
          if (taken.has(`${row},${column}`)) continue;
          let patchWidth = Math.min(across - column, 1 + Math.floor(Math.random() * 4));
          const patchHeight = Math.min(rows - row, 1 + Math.floor(Math.random() * 4));
          for (let w = 1; w < patchWidth; w++) {
            if (taken.has(`${row},${column + w}`)) {
              patchWidth = w;
              break;
            }
          }
          for (let r = 0; r < patchHeight; r++) {
            for (let w = 0; w < patchWidth; w++) taken.add(`${row + r},${column + w}`);
          }
          for (let w = 0; w < patchWidth; w++) {
            seam(at(row, column + w), at(row, column + w + 1));
            seam(at(row + patchHeight, column + w), at(row + patchHeight, column + w + 1));
          }
          for (let r = 0; r < patchHeight; r++) {
            seam(at(row + r, column), at(row + r + 1, column));
            seam(at(row + r, column + patchWidth), at(row + r + 1, column + patchWidth));
          }
        }
      }
      return { threads, top, seams };
    }
    /** The same key for a thread whichever end comes first. */
    static key(a, b) {
      const [first, second] = a[0] < b[0] || a[0] === b[0] && a[1] <= b[1] ? [a, b] : [b, a];
      return first.join(",") + " " + second.join(",");
    }
    /** The candidate top points that get pinned, by the attach option. */
    pinned(top) {
      const { attach, pins } = this.cloth;
      if (!top.length) return [];
      if (attach === "corners") return top.length > 1 ? [top[0], top[top.length - 1]] : top;
      if (attach === "center") return [top[Math.floor((top.length - 1) / 2)]];
      if (attach === "spaced") {
        const count = Math.max(2, Math.min(top.length, Math.round(pins)));
        const chosen = /* @__PURE__ */ new Set();
        for (let i = 0; i < count; i++) chosen.add(top[Math.round(i * (top.length - 1) / (count - 1))]);
        return [...chosen];
      }
      return top;
    }
    weave(svg) {
      const { clothWidth, clothHeight, top: topMargin, pattern } = this.cloth;
      const { threads, top, seams } = this.pattern();
      const size = pattern === "web" ? Math.min(clothWidth, clothHeight) : clothHeight;
      const width = clothWidth + 120;
      const height = topMargin + size * 1.5 + 60;
      this.setSize(width, height);
      const place = ([x, y]) => [width / 2 + x, topMargin + y];
      const round = (value) => String(Math.round(value * 1e3) / 1e3);
      const group = (id) => svg.querySelector(`[id^="${id}"]`) ?? svg.appendChild(this.group(id));
      const verlets = group("Verlets");
      const locks = group("Locks");
      const markers = group("Pins");
      for (const [a, b] of threads) {
        const [x1, y1] = place(a);
        const [x2, y2] = place(b);
        const element = document.createElementNS(SVG_NS, "line");
        element.setAttribute("x1", round(x1));
        element.setAttribute("y1", round(y1));
        element.setAttribute("x2", round(x2));
        element.setAttribute("y2", round(y2));
        element.setAttribute("class", "stretch-0");
        if (seams) element.setAttribute(seams.has(_ClothScene.key(a, b)) ? "data-seam" : "data-weave", "");
        verlets.append(element);
      }
      for (const pin of this.pinned(top)) {
        const [cx, cy] = place(pin);
        for (const target of [locks, markers]) {
          const circle = document.createElementNS(SVG_NS, "circle");
          circle.setAttribute("cx", round(cx));
          circle.setAttribute("cy", round(cy));
          circle.setAttribute("r", "3");
          target.append(circle);
        }
      }
    }
    onInit() {
      super.onInit();
      const factor = this.options.tearFactor;
      for (const stick of this.sticks) stick.tearResist = Infinity;
      this.options.tearFactor = factor;
      setTimeout(() => {
        if (this.isUnloaded) return;
        this.armed = true;
        this.setTearFactor(this.options.tearFactor);
      }, this.settleTime);
    }
    // Until the cloth has settled, only remember the setting.
    setTearFactor(factor) {
      if (this.armed) super.setTearFactor(factor);
      else this.options.tearFactor = factor;
    }
    group(id) {
      const group = document.createElementNS(SVG_NS, "g");
      group.id = id;
      return group;
    }
    update() {
      super.update();
      this.shadeByStretch();
    }
    shadeByStretch() {
      const { shades } = this.cloth;
      const limit = this.options.tearFactor > 1 ? this.options.tearFactor : 2;
      for (const [stick, { element }] of this.stickElements) {
        const dx = stick.pointb.x - stick.pointa.x;
        const dy = stick.pointb.y - stick.pointa.y;
        const stretch = Math.sqrt(dx * dx + dy * dy) / stick.hypotenuse - 1;
        const shade = stretch < 0.04 ? 0 : Math.min(shades - 1, 1 + Math.floor((stretch - 0.04) / (limit - 1.04) * (shades - 1)));
        if (this.shadeOf.get(element) !== shade) {
          this.shadeOf.set(element, shade);
          element.setAttribute("class", "stretch-" + shade);
        }
      }
    }
  };

  // src/paperjs/Point.ts
  var Point3 = class {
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
  var StickLink2 = class extends Stick {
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
  var Scene2 = class extends BaseScene {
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
      this.elementPoints.push(new Point3(point, segment.point));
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
      const link = p2.x < p1.x ? new StickLink2(p2, p1) : new StickLink2(p1, p2);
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
  var ColorPaperScene = class extends Scene2 {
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

  // src/examples/ColorSvgScene.ts
  var ColorSvgScene = class extends Scene {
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
  var DEFAULTS2 = {
    layout: "rings",
    count: 45,
    spacing: 60,
    spiralAngle: 137.508,
    spiralSpread: 0.5,
    segments: 3,
    length: 35.36,
    angle: 45,
    orient: "fixed"
  };
  var GenerativeSvgScene = class extends ColorSvgScene {
    generative;
    constructor(options = {}) {
      super(options);
      this.generative = { ...DEFAULTS2, ...options };
      this.snapDist = 1e-3;
    }
    onLoaded() {
      const svg = this.container.find("svg")[0];
      if (!svg || this.isUnloaded) return;
      this.svg = svg;
      this.addNewElements();
      super.onLoaded();
    }
    /**
     * A strand count that completes the layout at a density level (1 and up): whole rings
     * (1, 6, 15, 28, 45...), full odd-sided squares (1, 9, 25, 49...), or Fibonacci numbers for the
     * spiral (13, 21, 34, 55...), the counts at which a sunflower spiral looks finished.
     */
    static countFor(layout, density) {
      const level = Math.max(1, Math.round(density));
      if (layout === "grid") return (2 * level - 1) ** 2;
      if (layout === "spiral") {
        let [a, b] = [8, 13];
        for (let i = 1; i < level; i++) [a, b] = [b, a + b];
        return b;
      }
      return (level + 1) * (2 * level + 1);
    }
    /** Root positions for each strand, centred on 0,0, with the angle of each from the centre. */
    positions() {
      const { layout, count, spacing, spiralAngle, spiralSpread } = this.generative;
      const positions = [];
      if (layout === "spiral") {
        const step = spiralAngle * Math.PI / 180;
        for (let i = 0; i < count; i++) {
          const around = i * step;
          const distance = spacing * 0.5 * Math.pow(i, spiralSpread);
          positions.push({ x: Math.cos(around) * distance, y: Math.sin(around) * distance, around });
        }
      } else if (layout === "grid") {
        const columns = Math.ceil(Math.sqrt(count));
        const rows = Math.ceil(count / columns);
        for (let i = 0; i < count; i++) {
          const x = (i % columns - (columns - 1) / 2) * spacing;
          const y = (Math.floor(i / columns) - (rows - 1) / 2) * spacing;
          positions.push({ x, y, around: Math.atan2(y, x) });
        }
      } else {
        for (let ring = 0; positions.length < count; ring++) {
          const inRing = ring * 4 + 1;
          for (let i = 0; i < inRing && positions.length < count; i++) {
            const around = 2 * Math.PI * i / inRing;
            positions.push({ x: Math.cos(around) * ring * spacing, y: Math.sin(around) * ring * spacing, around });
          }
        }
      }
      return positions;
    }
    addNewElements = () => {
      const verletGroup = this.svg.querySelector("#Verlets");
      const lockGroup = this.svg.querySelector("#Locks");
      const windGroup = this.svg.querySelector("#Wind");
      const lines = verletGroup ? [...verletGroup.querySelectorAll("line")] : [];
      const lock = lockGroup?.querySelector("circle");
      const wind = windGroup?.querySelector("circle");
      if (!verletGroup || !lockGroup || !windGroup || !lines.length || !lock || !wind) return;
      const { segments, length, angle, orient } = this.generative;
      const positions = this.positions();
      const reach = Math.max(0, ...positions.map(({ x, y }) => Math.hypot(x, y)));
      const radius = reach + length + 60;
      this.setSize(radius * 2, radius * 2);
      const firstWidth = parseFloat(lines[0].getAttribute("stroke-width") ?? "1");
      const lastWidth = parseFloat(lines[lines.length - 1].getAttribute("stroke-width") ?? String(firstWidth));
      const step = length / Math.max(1, segments);
      const round = (value) => String(Math.round(value * 1e4) / 1e4);
      positions.forEach(({ x, y, around }, strand) => {
        const rootX = radius + x + strand * 3e-3;
        const rootY = radius + y;
        const direction = angle * Math.PI / 180 + (orient === "radial" ? around : 0);
        const dx = Math.cos(direction) * step;
        const dy = Math.sin(direction) * step;
        const newLock = lock.cloneNode(true);
        this.assignCirclePosition(newLock, rootX, rootY);
        lockGroup.append(newLock);
        const newWind = wind.cloneNode(true);
        this.assignCirclePosition(newWind, rootX + dx * segments, rootY + dy * segments);
        windGroup.append(newWind);
        for (let i = 0; i < segments; i++) {
          const line = lines[0].cloneNode(true);
          line.setAttribute("x1", round(rootX + dx * i));
          line.setAttribute("y1", round(rootY + dy * i));
          line.setAttribute("x2", round(rootX + dx * (i + 1)));
          line.setAttribute("y2", round(rootY + dy * (i + 1)));
          const t = segments > 1 ? i / (segments - 1) : 0;
          line.setAttribute("stroke-width", round(firstWidth + (lastWidth - firstWidth) * t));
          verletGroup.append(line);
        }
      });
      for (const line of lines) line.remove();
      wind.remove();
      lock.remove();
    };
    assignCirclePosition(circle, x, y) {
      circle.setAttribute("cx", String(x));
      circle.setAttribute("cy", String(y));
    }
  };

  // src/examples/GrassScene.ts
  var SVG_NS2 = "http://www.w3.org/2000/svg";
  var DEFAULTS3 = {
    count: 100,
    dandelions: 7,
    minHeight: 110,
    maxHeight: 360,
    width: 1100,
    seed: 1,
    colors: ["#2f5d3a", "#3f7a45", "#5c9a4c", "#86b85a", "#b4d46e"]
  };
  function random(seed) {
    let t = seed >>> 0;
    return () => {
      t = t + 1831565813 >>> 0;
      let r = Math.imul(t ^ t >>> 15, 1 | t);
      r = r + Math.imul(r ^ r >>> 7, 61 | r) ^ r;
      return ((r ^ r >>> 14) >>> 0) / 4294967296;
    };
  }
  var GrassScene = class extends Scene {
    grass;
    strands = [];
    /** 0 to 1: how strongly a strand springs back to its pose each frame. */
    spring = 0.12;
    /** 0 to 1: how much of the spring-back is damped. 0 lets strands swing past upright; 1 eases them back without overshoot. */
    settle = 0.3;
    /** Furthest any joint can bend away from its drawn angle, in radians, so no strand folds over. */
    maxBend = 0.7;
    /** How hard the pointer brushes the grass aside. */
    brush = 0.5;
    /** Reach of the pointer's brush, in SVG units. */
    brushRadius = 70;
    /** Ground line, in SVG units. */
    groundY = 0;
    pointer = null;
    constructor(options = {}) {
      super({ constraintIterations: 4, friction: 0.97, ...options });
      this.grass = { ...DEFAULTS3, ...options };
    }
    onLoaded() {
      const svg = this.container.find("svg")[0];
      if (!svg || this.isUnloaded) return;
      this.svg = svg;
      this.build(svg);
      super.onLoaded();
    }
    build(svg) {
      const { count, dandelions, minHeight, maxHeight, width, seed, colors } = this.grass;
      const rand = random(seed);
      const height = maxHeight + 80;
      this.groundY = height - 20;
      this.setSize(width, height);
      const group = document.createElementNS(SVG_NS2, "g");
      group.id = "Grass";
      svg.append(group);
      const plan = Array.from({ length: count }, (_, i) => {
        const depth = rand();
        const across = (i + 0.5) / count;
        const edge = Math.min(1, Math.min(across, 1 - across) / 0.25);
        const envelope = 0.12 + 0.88 * edge * edge * (3 - 2 * edge);
        const tall = Math.pow(rand(), 0.8);
        const length = Math.max(20, (minHeight + (maxHeight - minHeight) * tall * (0.75 + depth * 0.25)) * envelope);
        return { i, depth, x: 40 + across * (width - 80), length, segments: 3 + Math.floor(rand() * 3) };
      });
      const heads = new Set(
        [...plan].sort((a, b) => b.length - a.length).slice(0, Math.min(dandelions, count)).map((strand) => strand.i)
      );
      plan.sort((a, b) => a.depth - b.depth);
      for (const { i, depth, x, length, segments } of plan) {
        const isHead = heads.has(i);
        const y = this.groundY;
        const points = [];
        for (let s = 0; s <= segments; s++) {
          const point = new Point(x, y - length * s / segments, s === 0);
          this.points.push(point);
          points.push(point);
          if (s > 0) this.sticks.push(new Stick(points[s - 1], point));
        }
        const element = document.createElementNS(SVG_NS2, "path");
        const color = isHead ? "#8fae6a" : colors[Math.min(colors.length - 1, Math.floor(depth * colors.length))];
        element.setAttribute("class", isHead ? "strand stem" : "strand");
        element.setAttribute("stroke", color);
        element.setAttribute("stroke-width", String(Math.round((1.2 + depth * 1.6 + (isHead ? 0.4 : 0)) * 10) / 10));
        group.append(element);
        let head = null;
        if (isHead) {
          head = document.createElementNS(SVG_NS2, "g");
          head.setAttribute("class", "head");
          const seeds = 16 + Math.floor(rand() * 6);
          const radius = 13 + rand() * 4;
          for (let k = 0; k < seeds; k++) {
            const a = k / seeds * Math.PI * 2 + rand() * 0.2;
            const inner = 3;
            const outer = radius * (0.85 + rand() * 0.15);
            const line = document.createElementNS(SVG_NS2, "line");
            line.setAttribute("x1", (Math.cos(a) * inner).toFixed(1));
            line.setAttribute("y1", (Math.sin(a) * inner).toFixed(1));
            line.setAttribute("x2", (Math.cos(a) * outer).toFixed(1));
            line.setAttribute("y2", (Math.sin(a) * outer).toFixed(1));
            head.append(line);
            const tuft = document.createElementNS(SVG_NS2, "circle");
            tuft.setAttribute("cx", (Math.cos(a) * outer).toFixed(1));
            tuft.setAttribute("cy", (Math.sin(a) * outer).toFixed(1));
            tuft.setAttribute("r", "1.2");
            head.append(tuft);
          }
          const core = document.createElementNS(SVG_NS2, "circle");
          core.setAttribute("class", "core");
          core.setAttribute("r", "3");
          head.append(core);
          group.append(head);
        }
        const angles = points.map((point, s) => s ? Math.atan2(point.y - points[s - 1].y, point.x - points[s - 1].x) : 0);
        this.strands.push({ points, shape: new Shape(points), angles, element, head });
      }
      const ground = document.createElementNS(SVG_NS2, "line");
      ground.setAttribute("class", "ground");
      ground.setAttribute("x1", "-4000");
      ground.setAttribute("x2", String(width + 4e3));
      ground.setAttribute("y1", String(this.groundY + 1));
      ground.setAttribute("y2", String(this.groundY + 1));
      svg.append(ground);
    }
    onInit() {
      super.onInit();
      this.plugins.unshift({
        init: () => {
        },
        update: () => this.brushPoints(),
        unload: () => {
          this.svg?.removeEventListener("pointermove", this.onPointer);
          this.svg?.removeEventListener("pointerleave", this.onLeave);
        },
        afterConstraints: () => {
          for (const strand of this.strands) {
            this.bend(strand);
            const groundY = strand.points[0].y;
            for (const point of strand.points) if (point.y > groundY) point.y = point.oldY = groundY;
          }
        }
      });
      for (const plugin of this.plugins) {
        const gain = plugin.gain;
        if (!(gain instanceof Map)) continue;
        for (const strand of this.strands) {
          const n = strand.points.length - 1;
          const tall = (strand.points[0].y - strand.points[n].y) / this.grass.maxHeight;
          strand.points.forEach((point, i) => gain.set(point, (0.3 + 0.7 * i / n) * (0.3 + 0.7 * tall)));
        }
      }
      const svg = this.svg;
      svg?.addEventListener("pointermove", this.onPointer);
      svg?.addEventListener("pointerleave", this.onLeave);
      this.draw();
    }
    /**
     * Springs each joint back toward its drawn bend, from the root up. A segment is turned toward
     * the angle it was drawn at relative to the segment below it, so a gust curves the whole strand
     * and no single joint can fold flat. Joints near the root are stiffer than those near the tip.
     */
    bend(strand) {
      const { points, angles } = strand;
      const n = points.length - 1;
      for (let s = 1; s <= n; s++) {
        const a = points[s - 1];
        const b = points[s];
        const below = s === 1 ? angles[0] : Math.atan2(a.y - points[s - 2].y, a.x - points[s - 2].x);
        const target = s === 1 ? angles[1] : below + (angles[s] - angles[s - 1]);
        const current = Math.atan2(b.y - a.y, b.x - a.x);
        let turn = target - current;
        turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
        const k = this.spring * (1.6 - (s - 1) / Math.max(1, n - 1));
        let left = turn * (1 - Math.min(1, k));
        if (Math.abs(left) > this.maxBend) left = Math.sign(left) * this.maxBend;
        const angle = target - left;
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        const x = a.x + Math.cos(angle) * length;
        const y = a.y + Math.sin(angle) * length;
        b.oldX += (x - b.x) * this.settle;
        b.oldY += (y - b.y) * this.settle;
        b.x = x;
        b.y = y;
      }
    }
    onPointer = (event) => {
      const matrix = this.svg?.getScreenCTM();
      if (!matrix) return;
      const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
      const last = this.pointer;
      this.pointer = { x: point.x, y: point.y, dx: last ? point.x - last.x : 0, dy: last ? point.y - last.y : 0 };
    };
    onLeave = () => {
      this.pointer = null;
    };
    /** Pushes points near the pointer along its movement, fading with distance. */
    brushPoints() {
      const pointer = this.pointer;
      if (!pointer || !this.brush) return;
      const { x, y } = pointer;
      let { dx, dy } = pointer;
      const speed = Math.hypot(dx, dy);
      if (speed > 40) {
        dx *= 40 / speed;
        dy *= 40 / speed;
      }
      const r = this.brushRadius;
      for (const strand of this.strands) {
        for (const point of strand.points) {
          if (point.locked) continue;
          const d = Math.hypot(point.x - x, point.y - y);
          if (d > r) continue;
          const k = (1 - d / r) * this.brush * 0.1;
          point.force(dx * k, dy * k);
        }
      }
      pointer.dx = pointer.dy = 0;
    }
    update() {
      super.update();
      this.draw();
    }
    /** Draws each strand as one smooth stroke through its points, and moves seed heads to the tips. */
    draw() {
      const f = (value) => Math.round(value * 10) / 10;
      for (const strand of this.strands) {
        const p2 = strand.points;
        let d = `M${f(p2[0].x)} ${f(p2[0].y)}`;
        for (let i = 1; i < p2.length - 1; i++) {
          d += `Q${f(p2[i].x)} ${f(p2[i].y)} ${f((p2[i].x + p2[i + 1].x) / 2)} ${f((p2[i].y + p2[i + 1].y) / 2)}`;
        }
        const tip = p2[p2.length - 1];
        d += `L${f(tip.x)} ${f(tip.y)}`;
        strand.element.setAttribute("d", d);
        if (strand.head) {
          const before = p2[p2.length - 2];
          const angle = Math.atan2(tip.y - before.y, tip.x - before.x) * 180 / Math.PI + 90;
          strand.head.setAttribute("transform", `translate(${f(tip.x)} ${f(tip.y)}) rotate(${f(angle)})`);
        }
      }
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

  // src/plugins/SoftBodyCollide.ts
  var SoftBodyCollide = class _SoftBodyCollide extends BasePlugin {
    bodies = [];
    init(scene) {
      super.init(scene);
      this.bodies = scene.softBodies ?? [];
    }
    afterConstraints = () => {
      const boxes = this.bodies.map((body) => _SoftBodyCollide.boundingBox(body.points));
      for (let i = 0; i < this.bodies.length; i++) {
        for (let j = 0; j < this.bodies.length; j++) {
          if (i === j || !_SoftBodyCollide.overlaps(boxes[i], boxes[j])) continue;
          for (const point of this.bodies[i].points) {
            if (_SoftBodyCollide.contains(this.bodies[j].points, point.x, point.y)) {
              _SoftBodyCollide.pushOut(point, this.bodies[j].points);
            }
          }
        }
      }
    };
    /** The soft body under a position in SVG coordinates, if any. */
    bodyAt(x, y) {
      return this.bodies.find((body) => _SoftBodyCollide.contains(body.points, x, y)) ?? null;
    }
    static boundingBox(points) {
      let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
      for (const { x, y } of points) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
      return { left, top, right, bottom };
    }
    static overlaps(a, b) {
      return a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom;
    }
    static contains(polygon, x, y) {
      let inside = false;
      for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const a = polygon[i];
        const b = polygon[j];
        if (a.y > y !== b.y > y && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) inside = !inside;
      }
      return inside;
    }
    // Moves the point and the edge it crossed halfway each, so momentum is shared.
    static pushOut(point, polygon) {
      let best = null;
      for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const a = polygon[j];
        const b = polygon[i];
        const ex = b.x - a.x;
        const ey = b.y - a.y;
        const lengthSquared = ex * ex + ey * ey || 1;
        const t = Math.max(0, Math.min(1, ((point.x - a.x) * ex + (point.y - a.y) * ey) / lengthSquared));
        const x = a.x + ex * t;
        const y = a.y + ey * t;
        const distance = (point.x - x) ** 2 + (point.y - y) ** 2;
        if (!best || distance < best.distance) best = { a, b, t, x, y, distance };
      }
      if (!best) return;
      const dx = best.x - point.x;
      const dy = best.y - point.y;
      point.x += dx * 0.5;
      point.y += dy * 0.5;
      for (const [edgePoint, share] of [[best.a, 1 - best.t], [best.b, best.t]]) {
        if (edgePoint.locked) continue;
        edgePoint.x -= dx * 0.5 * share;
        edgePoint.y -= dy * 0.5 * share;
      }
    }
  };

  // src/util/PlotterFont.ts
  var DEFINITIONS = {
    A: [4, ["0,6 2,0 4,6", "0.67,4 3.33,4"]],
    B: [4, ["0,3 0,0 3,0 3.7,0.7 3.7,2.3 3,3 0,3 0,6 3,6 4,5 4,4 3,3"]],
    C: [4, ["4,1 3,0 1,0 0,1 0,5 1,6 3,6 4,5"]],
    D: [4, ["0,0 0,6 2.5,6 4,4.5 4,1.5 2.5,0 0,0"]],
    E: [4, ["4,0 0,0 0,6 4,6", "0,3 3,3"]],
    F: [4, ["4,0 0,0 0,6", "0,3 3,3"]],
    G: [4, ["4,1 3,0 1,0 0,1 0,5 1,6 3,6 4,5 4,3.5 2.2,3.5"]],
    H: [4, ["0,0 0,6", "4,0 4,6", "0,3 4,3"]],
    I: [1, ["0.5,0 0.5,6"]],
    J: [4, ["4,0 4,5 3,6 1,6 0,5"]],
    K: [4, ["0,0 0,6", "4,0 0,4", "1.33,2.67 4,6"]],
    L: [4, ["0,0 0,6 4,6"]],
    M: [5, ["0,6 0,0 2.5,4 5,0 5,6"]],
    N: [4, ["0,6 0,0 4,6 4,0"]],
    O: [4, ["1.2,0 2.8,0 4,1.2 4,4.8 2.8,6 1.2,6 0,4.8 0,1.2 1.2,0"]],
    P: [4, ["0,6 0,0 3,0 4,1 4,2 3,3 0,3"]],
    Q: [4, ["1.2,0 2.8,0 4,1.2 4,4.8 2.8,6 1.2,6 0,4.8 0,1.2 1.2,0", "2.4,4.4 4.3,6.5"]],
    R: [4, ["0,6 0,0 3,0 4,1 4,2 3,3 0,3", "2,3 4,6"]],
    S: [4, ["4,1 3,0 1,0 0,1 0,2 1,3 3,3 4,4 4,5 3,6 1,6 0,5"]],
    T: [4, ["0,0 4,0", "2,0 2,6"]],
    U: [4, ["0,0 0,4.6 1.2,6 2.8,6 4,4.6 4,0"]],
    V: [4, ["0,0 2,6 4,0"]],
    W: [5, ["0,0 1.25,6 2.5,2 3.75,6 5,0"]],
    X: [4, ["0,0 4,6", "4,0 0,6"]],
    Y: [4, ["0,0 2,3 4,0", "2,3 2,6"]],
    Z: [4, ["0,0 4,0 0,6 4,6"]],
    "0": [4, ["1,0 3,0 4,1 4,5 3,6 1,6 0,5 0,1 1,0", "4,1 0,5"]],
    "1": [3, ["0.5,1 1.5,0 1.5,6", "0.5,6 2.5,6"]],
    "2": [4, ["0,1 1,0 3,0 4,1 4,2 0,6 4,6"]],
    "3": [4, ["0,1 1,0 3,0 4,1 4,2 3,3 4,4 4,5 3,6 1,6 0,5", "1.5,3 3,3"]],
    "4": [4, ["3,6 3,0 0,4 4,4"]],
    "5": [4, ["4,0 0,0 0,3 3,3 4,4 4,5 3,6 0,6"]],
    "6": [4, ["4,1 3,0 1,0 0,1 0,5 1,6 3,6 4,5 4,4 3,3 0,3"]],
    "7": [4, ["0,0 4,0 1.5,6"]],
    "8": [4, ["1,3 0,2 0,1 1,0 3,0 4,1 4,2 3,3 1,3 0,4 0,5 1,6 3,6 4,5 4,4 3,3"]],
    "9": [4, ["4,3 1,3 0,2 0,1 1,0 3,0 4,1 4,5 3,6 1,6 0,5"]],
    ".": [1, ["0.5,5.5 0.5,6"]],
    ",": [1, ["0.5,5.3 0,6.6"]],
    "!": [1, ["0.5,0 0.5,4", "0.5,5.5 0.5,6"]],
    "?": [4, ["0,1 1,0 3,0 4,1 4,2 2,3.5 2,4.3", "2,5.5 2,6"]],
    "-": [3, ["0,3 3,3"]],
    "+": [4, ["0,3 4,3", "2,1 2,5"]],
    "'": [1, ["0.5,0 0.5,1.5"]],
    ":": [1, ["0.5,1.5 0.5,2", "0.5,5.5 0.5,6"]],
    "/": [3, ["0,6 3,0"]]
  };
  var parse = (stroke) => stroke.trim().split(/\s+/).map((pair) => pair.split(",").map(Number));
  var PlotterFont = class _PlotterFont {
    static height = 6;
    static spaceWidth = 3;
    static glyph(character) {
      const definition = DEFINITIONS[character.toUpperCase()];
      if (!definition) return null;
      return { width: definition[0], strokes: definition[1].map(parse) };
    }
    /** The font's own corners, cut at 45 degrees, count as this much roundness. */
    static baseRoundness = 0.2;
    /**
     * A restyled copy of a glyph.
     * width stretches it sideways (1 is as drawn). roundness runs from 0 (square corners) through
     * baseRoundness (the cut corners as drawn) to 1 (every corner curved as far as it can go).
     */
    static styled(glyph, { width = 1, roundness = _PlotterFont.baseRoundness } = {}) {
      let strokes = glyph.strokes.map((stroke) => stroke.map(([x, y]) => [x * width, y]));
      const base = _PlotterFont.baseRoundness;
      if (roundness < base) {
        strokes = strokes.map((stroke) => _PlotterFont.sharpen(stroke, (base - roundness) / base, Math.max(1, width)));
      } else if (roundness > base) {
        const shared = _PlotterFont.sharedVertices(strokes);
        strokes = strokes.map((stroke) => _PlotterFont.round(stroke, (roundness - base) / (1 - base), shared));
      }
      return { width: glyph.width * width, strokes };
    }
    // Junctions: vertices the pen passes through more than once, in one stroke or several
    // (the middle of a B). Rounding them would pull the meeting lines apart.
    static sharedVertices(strokes) {
      const key = ([x, y]) => x.toFixed(3) + "," + y.toFixed(3);
      const visits = /* @__PURE__ */ new Map();
      for (const stroke of strokes) {
        const vertices = _PlotterFont.closed(stroke) ? stroke.slice(0, -1) : stroke;
        for (const vertex of vertices) visits.set(key(vertex), (visits.get(key(vertex)) ?? 0) + 1);
      }
      return (vertex) => (visits.get(key(vertex)) ?? 0) > 1;
    }
    static closed(stroke) {
      const first = stroke[0];
      const last = stroke[stroke.length - 1];
      return stroke.length > 3 && Math.hypot(first[0] - last[0], first[1] - last[1]) < 1e-6;
    }
    /**
     * Grows the font's short 45-degree corner cuts back toward the square corner they replace.
     * amount 1 closes them completely.
     */
    static sharpen(stroke, amount, scale) {
      const closed = _PlotterFont.closed(stroke);
      const points = closed ? stroke.slice(0, -1) : stroke.slice();
      const count = points.length;
      const result = points.map((point) => [...point]);
      const axis = (a, b) => Math.abs(a[0] - b[0]) < 1e-6 || Math.abs(a[1] - b[1]) < 1e-6;
      for (let i = 0; i < count; i++) {
        const j = i + 1;
        if (!closed && (i === 0 || j >= count - 1)) continue;
        const before = points[(i - 1 + count) % count];
        const a = points[i];
        const b = points[j % count];
        const after = points[(j + 1) % count];
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (axis(a, b) || length > 2.2 * scale || !axis(before, a) || !axis(b, after)) continue;
        const corner = _PlotterFont.intersect(before, a, b, after);
        if (!corner) continue;
        const outward = (corner[0] - a[0]) * (a[0] - before[0]) + (corner[1] - a[1]) * (a[1] - before[1]) >= 0;
        if (!outward) continue;
        result[i] = [a[0] + (corner[0] - a[0]) * amount, a[1] + (corner[1] - a[1]) * amount];
        result[j % count] = [b[0] + (corner[0] - b[0]) * amount, b[1] + (corner[1] - b[1]) * amount];
      }
      const cleaned = result.filter((point, i) => {
        const previous = result[(i - 1 + count) % count];
        return i === 0 && !closed ? true : Math.hypot(point[0] - previous[0], point[1] - previous[1]) > 1e-6;
      });
      return closed ? [...cleaned, cleaned[0]] : cleaned;
    }
    /** Longest stretch of a run, in font units, that a corner curve may use up. */
    static maxCurve = 1.8;
    /** Replaces each corner with a curve; amount 1 uses up to half of each run, or maxCurve units. */
    static round(stroke, amount, shared) {
      const closed = _PlotterFont.closed(stroke);
      const points = closed ? stroke.slice(0, -1) : stroke;
      const count = points.length;
      const result = [];
      for (let i = 0; i < count; i++) {
        const vertex = points[i];
        const isEnd = !closed && (i === 0 || i === count - 1);
        if (isEnd || shared(vertex)) {
          result.push(vertex);
          continue;
        }
        const before = points[(i - 1 + count) % count];
        const after = points[(i + 1) % count];
        const lengthBefore = Math.hypot(before[0] - vertex[0], before[1] - vertex[1]);
        const lengthAfter = Math.hypot(after[0] - vertex[0], after[1] - vertex[1]);
        const distance = amount * Math.min(lengthBefore / 2, lengthAfter / 2, _PlotterFont.maxCurve);
        if (!distance) {
          result.push(vertex);
          continue;
        }
        const start = [
          vertex[0] + (before[0] - vertex[0]) * distance / lengthBefore,
          vertex[1] + (before[1] - vertex[1]) * distance / lengthBefore
        ];
        const end = [
          vertex[0] + (after[0] - vertex[0]) * distance / lengthAfter,
          vertex[1] + (after[1] - vertex[1]) * distance / lengthAfter
        ];
        const steps = 4;
        for (let k = 0; k <= steps; k++) {
          const t = k / steps;
          const u = 1 - t;
          result.push([
            u * u * start[0] + 2 * u * t * vertex[0] + t * t * end[0],
            u * u * start[1] + 2 * u * t * vertex[1] + t * t * end[1]
          ]);
        }
      }
      const deduped = result.filter((point, i) => i === 0 || Math.hypot(point[0] - result[i - 1][0], point[1] - result[i - 1][1]) > 1e-6);
      return closed ? [...deduped, deduped[0]] : deduped;
    }
    /** Where the line through p1 and p2 meets the line through p3 and p4. */
    static intersect(p1, p2, p3, p4) {
      const d = (p1[0] - p2[0]) * (p3[1] - p4[1]) - (p1[1] - p2[1]) * (p3[0] - p4[0]);
      if (Math.abs(d) < 1e-9) return null;
      const a = p1[0] * p2[1] - p1[1] * p2[0];
      const b = p3[0] * p4[1] - p3[1] * p4[0];
      return [(a * (p3[0] - p4[0]) - (p1[0] - p2[0]) * b) / d, (a * (p3[1] - p4[1]) - (p1[1] - p2[1]) * b) / d];
    }
    /**
     * The glyph as separate line segments. Where a stroke ends on the middle of another
     * (the bar of an E), that segment is split there so the two share a point and move together.
     * Segments longer than maxLength units are cut into equal pieces.
     */
    static segments(glyph, maxLength = Infinity) {
      const vertices = glyph.strokes.flat();
      const segments = [];
      for (const stroke of glyph.strokes) {
        for (let i = 1; i < stroke.length; i++) {
          const [ax, ay] = stroke[i - 1];
          const [bx, by] = stroke[i];
          const dx = bx - ax;
          const dy = by - ay;
          const lengthSquared = dx * dx + dy * dy;
          if (!lengthSquared) continue;
          const stops = [0, 1];
          for (const [vx, vy] of vertices) {
            const t = ((vx - ax) * dx + (vy - ay) * dy) / lengthSquared;
            if (t <= 1e-3 || t >= 0.999) continue;
            const distance = Math.hypot(ax + dx * t - vx, ay + dy * t - vy);
            if (distance < 0.01) stops.push(t);
          }
          stops.sort((a, b) => a - b);
          for (let s = 1; s < stops.length; s++) {
            const from = stops[s - 1];
            const to = stops[s];
            if (to - from < 1e-6) continue;
            const pieces = Math.max(1, Math.ceil(Math.sqrt(lengthSquared) * (to - from) / maxLength));
            for (let p2 = 0; p2 < pieces; p2++) {
              const t1 = from + (to - from) * p2 / pieces;
              const t2 = from + (to - from) * (p2 + 1) / pieces;
              const start = p2 === 0 ? _PlotterFont.at(stroke, i, from, ax, ay, dx, dy) : [ax + dx * t1, ay + dy * t1];
              const end = p2 === pieces - 1 ? _PlotterFont.at(stroke, i, to, ax, ay, dx, dy) : [ax + dx * t2, ay + dy * t2];
              segments.push([start[0], start[1], end[0], end[1]]);
            }
          }
        }
      }
      return segments;
    }
    static at(stroke, i, t, ax, ay, dx, dy) {
      if (t === 0) return stroke[i - 1];
      if (t === 1) return stroke[i];
      return [ax + dx * t, ay + dy * t];
    }
  };

  // src/examples/JellyTextScene.ts
  var SVG_NS3 = "http://www.w3.org/2000/svg";
  var DEFAULTS4 = {
    text: "JELLY",
    unit: 22,
    thickness: 28,
    bubbliness: 0.5,
    tracking: 10,
    colors: ["#ff5d73", "#ffb84d", "#5ee6a8", "#4dc3ff", "#b48cff"],
    drop: 140,
    size: 0
  };
  var JellyTextScene = class _JellyTextScene extends Scene {
    jelly;
    letters = [];
    /** How strongly each letter returns to its shape each frame, 0 to 1. */
    firmness = 0.3;
    /** 0 to 1: how much a tipped letter rights itself. 0 lets letters topple; 1 keeps them upright. */
    upright = 0.5;
    /** 0 to 1: how firmly each short stretch of a band holds its own shape, which keeps the shell from folding. */
    shell = 0.5;
    /** A triangle squashed below this share of its rest area is pushed back open, so it never turns inside out. */
    static minArea = 0.3;
    /** Height of the floor, in SVG units, for a Bounds plugin. */
    floorY = 0;
    constructor(options = {}) {
      super({ constraintIterations: 4, friction: 0.995, ...options });
      this.jelly = { ...DEFAULTS4, ...options };
    }
    onLoaded() {
      const svg = this.container.find("svg")[0];
      if (!svg || this.isUnloaded) return;
      this.svg = svg;
      this.build(svg);
      super.onLoaded();
    }
    build(svg) {
      const { text, unit, thickness, bubbliness, tracking, colors, drop, size } = this.jelly;
      const roundness = Math.min(1, PlotterFont.baseRoundness + bubbliness * (1 - PlotterFont.baseRoundness));
      const glyphs = [...text].map((character) => {
        const glyph = PlotterFont.glyph(character);
        return glyph ? PlotterFont.styled(glyph, { roundness }) : null;
      });
      const space = PlotterFont.spaceWidth * unit;
      const advance = (glyph) => (glyph ? glyph.width * unit + thickness : space) + tracking;
      const textWidth = glyphs.reduce((sum, glyph) => sum + advance(glyph), 0) - tracking;
      const margin = 80 + thickness;
      const letterHeight = PlotterFont.height * unit;
      const width = size > 0 ? size : Math.max(400, textWidth + margin * 2);
      const top = size > 0 ? (size - letterHeight) / 2 : 40 + thickness;
      this.floorY = size > 0 ? size : top + letterHeight + thickness / 2 + drop;
      this.setSize(width, size > 0 ? size : this.floorY + 20);
      const group = document.createElementNS(SVG_NS3, "g");
      group.id = "Jelly";
      svg.append(group);
      let x = (width - textWidth) / 2 + thickness / 2;
      let colorIndex = 0;
      for (const glyph of glyphs) {
        if (glyph) {
          const color = colors[colorIndex++ % colors.length];
          const letterGroup = document.createElementNS(SVG_NS3, "g");
          letterGroup.setAttribute("class", "letter");
          letterGroup.setAttribute("fill", color);
          letterGroup.setAttribute("stroke", color);
          group.append(letterGroup);
          const strokes = glyph.strokes.map((stroke) => stroke.map(([gx, gy]) => [x + gx * unit, top + gy * unit]));
          this.letters.push(this.extrude(strokes, letterGroup));
        }
        x += advance(glyph);
      }
    }
    /** Builds one letter's points, sticks and outline paths from its pen strokes. */
    extrude(strokes, parent) {
      const { thickness, bubbliness } = this.jelly;
      const half = thickness / 2;
      const step = Math.max(5, thickness * 0.45);
      const letter = { points: [], bands: [], pieces: [], shape: new Shape([]), clusters: [], triangles: [] };
      const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      const add = (x, y) => {
        const point = new Point(x, y);
        this.points.push(point);
        letter.points.push(point);
        return point;
      };
      const join = (a, b, stiffness = 1) => {
        const stick = new Stick(a, b);
        stick.stiffness = stiffness;
        this.sticks.push(stick);
      };
      for (const stroke of strokes) {
        const closed = stroke.length > 3 && Math.hypot(stroke[0][0] - stroke[stroke.length - 1][0], stroke[0][1] - stroke[stroke.length - 1][1]) < 1e-6;
        const samples = [];
        for (let i = 0; i < stroke.length - 1; i++) {
          const [ax, ay] = stroke[i];
          const [bx, by] = stroke[i + 1];
          const pieces = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / step));
          for (let j = 0; j < pieces; j++) samples.push([ax + (bx - ax) * j / pieces, ay + (by - ay) * j / pieces]);
        }
        if (!closed) samples.push(stroke[stroke.length - 1]);
        const count = samples.length;
        if (count < 2) continue;
        const direction = (from, to) => {
          const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
          return [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
        };
        const left = [];
        const right = [];
        samples.forEach((sample, i) => {
          const previous = i > 0 ? samples[i - 1] : closed ? samples[count - 1] : null;
          const next = i < count - 1 ? samples[i + 1] : closed ? samples[0] : null;
          const into = previous ? direction(previous, sample) : direction(sample, next);
          const out = next ? direction(sample, next) : into;
          let nx = -(into[1] + out[1]);
          let ny = into[0] + out[0];
          const length = Math.hypot(nx, ny) || 1;
          nx /= length;
          ny /= length;
          const mitre = Math.min(2, 1 / Math.max(0.5, nx * -into[1] + ny * into[0]));
          left.push(add(sample[0] + nx * half * mitre, sample[1] + ny * half * mitre));
          right.push(add(sample[0] - nx * half * mitre, sample[1] - ny * half * mitre));
        });
        const cells = closed ? count : count - 1;
        for (let i = 0; i < count; i++) join(left[i], right[i]);
        for (let i = 0; i < cells; i++) {
          const j = (i + 1) % count;
          join(left[i], left[j]);
          join(right[i], right[j]);
          join(left[i], right[j]);
          join(right[i], left[j]);
        }
        for (let i = 0; i < (closed ? count : count - 2); i++) {
          const k = (i + 2) % count;
          join(left[i], left[k], 0.5);
          join(right[i], right[k], 0.5);
          join(left[i], right[k], 0.5);
          join(right[i], left[k], 0.5);
        }
        const cap = (end, inward) => {
          if (closed || bubbliness < 0.05) return null;
          const cx = (left[end].x + right[end].x) / 2;
          const cy = (left[end].y + right[end].y) / 2;
          const [dx, dy] = direction(samples[inward], samples[end]);
          const tip = add(cx + dx * half * bubbliness, cy + dy * half * bubbliness);
          for (const point of [left[end], right[end], left[inward], right[inward]]) join(tip, point);
          letter.pieces.push({ outline: [left[end], tip, right[end]], outer: [[left[end], tip], [tip, right[end]]] });
          return tip;
        };
        const startCap = cap(0, 1);
        const endCap = cap(count - 1, count - 2);
        for (let i = 0; i < cells; i++) {
          const j = (i + 1) % count;
          letter.pieces.push({ outline: [left[i], left[j], right[j], right[i]], outer: [[left[i], left[j]], [right[j], right[i]]] });
          for (const [a, b, c] of [[left[i], left[j], right[j]], [left[i], right[j], right[i]], [left[i], left[j], right[i]], [left[j], right[j], right[i]]]) {
            const rest = cross(a, b, c);
            if (Math.abs(rest) > step * thickness * 0.2) letter.triangles.push({ a, b, c, rest });
          }
        }
        const rungs = (from, to) => {
          const points = [];
          for (let i = from; i <= to; i++) points.push(left[(i + count) % count], right[(i + count) % count]);
          return points;
        };
        if (count <= 4 && !closed) letter.clusters.push(new Shape([...rungs(0, count - 1), ...[startCap, endCap].filter((p2) => !!p2)]));
        else {
          const starts = closed ? count : count - 3;
          for (let i = 0; i < starts; i++) {
            const points = rungs(i, i + 3);
            if (!closed && i === 0 && startCap) points.push(startCap);
            if (!closed && i === starts - 1 && endCap) points.push(endCap);
            letter.clusters.push(new Shape(points));
          }
        }
        const element = document.createElementNS(SVG_NS3, "path");
        if (closed) element.setAttribute("fill-rule", "evenodd");
        parent.append(element);
        letter.bands.push({ left, right, closed, startCap, endCap, element });
      }
      const reach = thickness * 0.75;
      const bandOf = /* @__PURE__ */ new Map();
      letter.bands.forEach((band, b) => [...band.left, ...band.right].forEach((point) => bandOf.set(point, b)));
      const edge = [...bandOf.keys()];
      for (let i = 0; i < edge.length; i++) {
        for (let j = i + 1; j < edge.length; j++) {
          if (bandOf.get(edge[i]) === bandOf.get(edge[j])) continue;
          if (Math.hypot(edge[i].x - edge[j].x, edge[i].y - edge[j].y) < reach) join(edge[i], edge[j], 0.5);
        }
      }
      letter.shape = new Shape(letter.points);
      return letter;
    }
    onInit() {
      super.onInit();
      this.plugins.unshift({
        init: () => {
        },
        update: () => {
        },
        unload: () => {
        },
        afterConstraints: () => {
          for (const letter of this.letters) this.holdShape(letter);
          this.collide();
        }
      });
      this.plugins.push({
        init: () => {
        },
        update: () => {
        },
        unload: () => {
        },
        afterConstraints: () => {
          for (const letter of this.letters) _JellyTextScene.unfold(letter.triangles);
        }
      });
      this.draw();
    }
    /** Pulls a letter's points toward its rest shape, moved and turned to fit where it is now. */
    holdShape(letter) {
      letter.shape.stiffness = this.firmness;
      letter.shape.upright = this.upright;
      letter.shape.solve();
      for (const cluster of letter.clusters) {
        cluster.stiffness = this.shell;
        cluster.solve();
      }
      _JellyTextScene.unfold(letter.triangles);
    }
    /**
     * Opens any triangle squashed below minArea of its rest area, or turned inside out, by moving its
     * corners straight along the area's gradient until it is back at that size.
     */
    static unfold(triangles) {
      for (const { a, b, c, rest } of triangles) {
        const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
        const target = rest * _JellyTextScene.minArea;
        if (rest > 0 ? area >= target : area <= target) continue;
        const wa = a.locked || a.down ? 0 : 1;
        const wb = b.locked || b.down ? 0 : 1;
        const wc = c.locked || c.down ? 0 : 1;
        const gax = b.y - c.y, gay = c.x - b.x;
        const gbx = c.y - a.y, gby = a.x - c.x;
        const gcx = a.y - b.y, gcy = b.x - a.x;
        const sum = wa * (gax * gax + gay * gay) + wb * (gbx * gbx + gby * gby) + wc * (gcx * gcx + gcy * gcy);
        if (sum < 1e-9) continue;
        const lambda = (target - area) / sum;
        a.x += lambda * wa * gax;
        a.y += lambda * wa * gay;
        b.x += lambda * wb * gbx;
        b.y += lambda * wb * gby;
        c.x += lambda * wc * gcx;
        c.y += lambda * wc * gcy;
      }
    }
    /** Pushes any point of one letter that is inside another letter back out. */
    collide() {
      const boxes = this.letters.map((letter) => SoftBodyCollide.boundingBox(letter.points));
      for (let i = 0; i < this.letters.length; i++) {
        for (let j = 0; j < this.letters.length; j++) {
          if (i === j || !SoftBodyCollide.overlaps(boxes[i], boxes[j])) continue;
          for (const piece of this.letters[j].pieces) {
            const box = SoftBodyCollide.boundingBox(piece.outline);
            if (!SoftBodyCollide.overlaps(box, boxes[i])) continue;
            for (const point of this.letters[i].points) {
              if (point.x < box.left || point.x > box.right || point.y < box.top || point.y > box.bottom) continue;
              if (SoftBodyCollide.contains(piece.outline, point.x, point.y)) _JellyTextScene.pushOut(point, piece.outer);
            }
          }
        }
      }
    }
    update() {
      super.update();
      this.draw();
    }
    /** Redraws each band's outline: one edge out, around the end, the other edge back. */
    draw() {
      const smooth = this.jelly.bubbliness > 0.05;
      const f = (value) => Math.round(value * 10) / 10;
      const run = (points, start, closed = false) => {
        if (!smooth) return points.map((p2, i) => (i || !start ? "L" : "M") + f(p2.x) + " " + f(p2.y)).join("");
        let d = "";
        const n = points.length;
        const mid = (a, b) => f((a.x + b.x) / 2) + " " + f((a.y + b.y) / 2);
        if (closed) {
          d += "M" + mid(points[n - 1], points[0]);
          for (let i = 0; i < n; i++) d += "Q" + f(points[i].x) + " " + f(points[i].y) + " " + mid(points[i], points[(i + 1) % n]);
          return d;
        }
        d += (start ? "M" : "L") + f(points[0].x) + " " + f(points[0].y);
        for (let i = 1; i < n - 1; i++) d += "Q" + f(points[i].x) + " " + f(points[i].y) + " " + mid(points[i], points[i + 1]);
        return d + "L" + f(points[n - 1].x) + " " + f(points[n - 1].y);
      };
      const around = (from, tip, to, inFrom, inTo) => {
        const cx = (from.x + to.x) / 2;
        const cy = (from.y + to.y) / 2;
        const ox = tip ? tip.x - cx : 0;
        const oy = tip ? tip.y - cy : 0;
        const outX = cx - (inFrom.x + inTo.x) / 2;
        const outY = cy - (inFrom.y + inTo.y) / 2;
        if (!tip || ox * outX + oy * outY <= 0) return "L" + f(to.x) + " " + f(to.y);
        return "Q" + f(from.x + ox) + " " + f(from.y + oy) + " " + f(tip.x) + " " + f(tip.y) + "Q" + f(to.x + ox) + " " + f(to.y + oy) + " " + f(to.x) + " " + f(to.y);
      };
      for (const letter of this.letters) {
        for (const band of letter.bands) {
          const { left, right } = band;
          let d;
          if (band.closed) {
            d = run(left, true, true) + "Z" + run(right, true, true) + "Z";
          } else {
            const back = [...right].reverse();
            const n = left.length;
            d = run(left, true) + around(left[n - 1], band.endCap, right[n - 1], left[n - 2], right[n - 2]) + run(back, false).replace(/^L[^LQ]*/, "") + around(right[0], band.startCap, left[0], right[1], left[1]) + "Z";
          }
          band.element.setAttribute("d", d);
        }
      }
    }
    /**
     * Moves a point out through the nearest outside edge of a stroke (never across the stroke's
     * inner seams), and that edge back the other way, sharing the correction.
     */
    static pushOut(point, edges) {
      let best = null;
      for (const [a, b] of edges) {
        const ex = b.x - a.x;
        const ey = b.y - a.y;
        const t = Math.max(0, Math.min(1, ((point.x - a.x) * ex + (point.y - a.y) * ey) / (ex * ex + ey * ey || 1)));
        const x = a.x + ex * t;
        const y = a.y + ey * t;
        const distance = (point.x - x) ** 2 + (point.y - y) ** 2;
        if (!best || distance < best.distance) best = { a, b, t, x, y, distance };
      }
      if (!best) return;
      const dx = best.x - point.x;
      const dy = best.y - point.y;
      point.x += dx * 0.6;
      point.y += dy * 0.6;
      for (const [edgePoint, share] of [[best.a, 1 - best.t], [best.b, best.t]]) {
        edgePoint.x -= dx * 0.4 * share;
        edgePoint.y -= dy * 0.4 * share;
      }
    }
    static centre(points) {
      let x = 0;
      let y = 0;
      for (const point of points) {
        x += point.x;
        y += point.y;
      }
      return [x / (points.length || 1), y / (points.length || 1)];
    }
  };

  // src/examples/PlotterTextScene.ts
  var SVG_NS4 = "http://www.w3.org/2000/svg";
  var PlotterTextScene = class extends Scene {
    plotter;
    constructor(options = {}) {
      super({ constraintIterations: 4, friction: 0.94, tearFactor: 2.2, ...options });
      this.plotter = { text: "PLOTTER", unit: 14, segmentLength: 1.5, tracking: 1.6, maxWidth: 1e3, margin: 40, canvasWidth: 0, canvasHeight: 0, glyphWidth: 1, roundness: PlotterFont.baseRoundness, ...options };
    }
    onLoaded() {
      const svg = this.container.find("svg")[0];
      if (!svg || this.isUnloaded) return;
      this.svg = svg;
      this.write(svg);
      super.onLoaded();
    }
    styledGlyphs = /* @__PURE__ */ new Map();
    /** The glyph for a character with this scene's width and roundness applied. */
    glyph(character) {
      if (!this.styledGlyphs.has(character)) {
        const glyph = PlotterFont.glyph(character);
        const { glyphWidth, roundness } = this.plotter;
        this.styledGlyphs.set(character, glyph && PlotterFont.styled(glyph, { width: glyphWidth, roundness }));
      }
      return this.styledGlyphs.get(character) ?? null;
    }
    layout() {
      const { text, unit, tracking, maxWidth, margin, glyphWidth } = this.plotter;
      const wordWidth = (word) => [...word].reduce((width, character) => width + ((this.glyph(character)?.width ?? 2) + tracking) * unit, 0) - tracking * unit;
      const space = (PlotterFont.spaceWidth * glyphWidth + tracking) * unit;
      const available = maxWidth - margin * 2;
      const pieces = (word) => {
        const result = [];
        let piece = "";
        for (const character of word) {
          if (piece && wordWidth(piece + character) > available) {
            result.push(piece);
            piece = "";
          }
          piece += character;
        }
        return piece ? [...result, piece] : result;
      };
      const lines = [];
      for (const paragraph of text.split(/\n/)) {
        let line = [];
        let width = 0;
        for (const word of paragraph.split(/\s+/).filter(Boolean).flatMap(pieces)) {
          const next = wordWidth(word);
          if (line.length && width + space + next > available) {
            lines.push(line);
            line = [];
            width = 0;
          }
          width += (line.length ? space : 0) + next;
          line.push(word);
        }
        lines.push(line);
      }
      const widths = lines.map((line) => line.reduce((sum, word, i) => sum + wordWidth(word) + (i ? space : 0), 0));
      return { lines, widths, space, lineHeight: (PlotterFont.height + 4) * unit };
    }
    write(svg) {
      const { unit, tracking, margin, segmentLength, canvasWidth, canvasHeight, maxWidth } = this.plotter;
      const { lines, widths, space, lineHeight } = this.layout();
      const textWidth = Math.ceil(Math.max(...widths, unit) + margin * 2);
      const textHeight = Math.ceil(lines.length * lineHeight - 4 * unit + margin * 2);
      const width = canvasWidth || textWidth;
      const height = canvasHeight || textHeight;
      const areaWidth = canvasWidth ? Math.min(maxWidth, canvasWidth) : width;
      const top = (height - textHeight) / 2 + margin;
      this.setSize(width, height);
      const group = svg.querySelector('[id^="Verlets"]') ?? svg.appendChild(document.createElementNS(SVG_NS4, "g"));
      if (!group.id) group.id = "Verlets";
      const round = (value) => String(Math.round(value * 100) / 100);
      lines.forEach((line, row) => {
        let x = (areaWidth - widths[row]) / 2;
        const y = top + row * lineHeight;
        line.forEach((word, i) => {
          if (i) x += space;
          for (const character of word) {
            const glyph = this.glyph(character);
            if (glyph) {
              for (const [x1, y1, x2, y2] of PlotterFont.segments(glyph, segmentLength)) {
                const element = document.createElementNS(SVG_NS4, "line");
                element.setAttribute("x1", round(x + x1 * unit));
                element.setAttribute("y1", round(y + y1 * unit));
                element.setAttribute("x2", round(x + x2 * unit));
                element.setAttribute("y2", round(y + y2 * unit));
                group.append(element);
              }
            }
            x += ((glyph?.width ?? 2) + tracking) * unit;
          }
          x -= tracking * unit;
        });
      });
    }
  };

  // src/examples/WindChimeScene.ts
  var SVG_NS5 = "http://www.w3.org/2000/svg";
  var DEFAULTS5 = {
    ratios: [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3, 2],
    order: "ramp",
    length: 300,
    diameter: 14,
    spacing: 46,
    beadRadius: 9,
    bounce: 0.35,
    sensitivity: 0.25
  };
  var WindChimeScene = class _WindChimeScene extends Scene {
    chime;
    tubes = [];
    beads = [];
    /** The sail's points, which catch the wind. */
    sail = [];
    /** The circle drawn for the sail, centred on its points each frame. */
    sailElement = null;
    /** Centre line of the chime, in SVG units. */
    centerX = 0;
    onStrike;
    /** Swiping the pointer through the tubes knocks them. */
    strum = true;
    /** While true (for example while something is being dragged), the pointer does not strum. */
    strumPaused = () => false;
    layout = null;
    touching = /* @__PURE__ */ new Set();
    pointer = null;
    lastPointer = null;
    constructor(options = {}) {
      super({ constraintIterations: 16, friction: 0.996, ...options });
      this.chime = { ...DEFAULTS5, ...options };
    }
    onLoaded() {
      const svg = this.container.find("svg")[0];
      if (!svg || this.isUnloaded) return;
      this.svg = svg;
      this.build(svg);
      super.onLoaded();
    }
    /** Writes the chime into the SVG as groups the scene then parses into points and sticks. */
    build(svg) {
      const { ratios, order, length, spacing } = this.chime;
      const count = ratios.length;
      const slots = ratios.map((ratio, index) => ({ ratio, index }));
      if (order === "arch") {
        const arranged = [];
        slots.forEach((slot, i) => i % 2 ? arranged.push(slot) : arranged.unshift(slot));
        slots.splice(0, count, ...arranged);
      }
      const lengths = slots.map((slot) => length / Math.sqrt(slot.ratio));
      const longest = Math.max(...lengths);
      const width = count * spacing + 260;
      const centerX = this.centerX = width / 2;
      const hookY = 30;
      const apexY = hookY + 40;
      const barY = apexY + 46;
      const tubeTop = barY + 26;
      const xAt = (slot) => centerX + (slot - (count - 1) / 2) * spacing;
      const tubes = slots.map((slot, i) => ({ x: xAt(i), top: tubeTop, length: lengths[i], ratio: slot.ratio, index: slot.index }));
      const beads = Array.from({ length: count - 1 }, (_, i) => ({
        x: (xAt(i) + xAt(i + 1)) / 2,
        y: tubeTop + 0.42 * Math.min(lengths[i], lengths[i + 1])
      }));
      const middle = beads[Math.floor((beads.length - 1) / 2)] ?? { x: centerX, y: tubeTop + longest * 0.42 };
      const sailTop = { x: middle.x, y: tubeTop + longest + 36 };
      const sailRadius = 26;
      const sail = Array.from({ length: 16 }, (_, i) => {
        const angle = -Math.PI / 2 + i * Math.PI / 8;
        return [sailTop.x + Math.cos(angle) * sailRadius, sailTop.y + sailRadius + Math.sin(angle) * sailRadius];
      });
      const layout = this.layout = { tubes, beads, sailTop, sail, bar: [] };
      this.setSize(width, sailTop.y + sailRadius * 2 + 50);
      const round = (value) => String(Math.round(value * 1e3) / 1e3);
      const group = (id) => {
        const g = document.createElementNS(SVG_NS5, "g");
        g.id = id;
        svg.append(g);
        return g;
      };
      const line = (parent, x1, y1, x2, y2, className = "") => {
        const element = document.createElementNS(SVG_NS5, "line");
        element.setAttribute("x1", round(x1));
        element.setAttribute("y1", round(y1));
        element.setAttribute("x2", round(x2));
        element.setAttribute("y2", round(y2));
        if (className) element.setAttribute("class", className);
        parent.append(element);
        return element;
      };
      const cords = group("Verlets-cords");
      const bar = group("Verlets-bar");
      const soft = group("SoftBodies");
      const tubeGroup = group("Verlets-tubes");
      const shine = group("Points-shine");
      const beadGroup = group("Beads");
      const locks = group("Locks");
      const lock = document.createElementNS(SVG_NS5, "circle");
      lock.setAttribute("cx", round(centerX));
      lock.setAttribute("cy", round(hookY));
      lock.setAttribute("r", "3");
      locks.append(lock);
      line(cords, centerX, hookY, centerX, apexY, "cord");
      const barXs = [xAt(0) - spacing * 0.7];
      tubes.forEach((tube, i) => {
        barXs.push(tube.x);
        if (i < beads.length) barXs.push(beads[i].x);
      });
      barXs.push(xAt(count - 1) + spacing * 0.7);
      barXs.forEach((x, i) => {
        if (i === 0 || i === barXs.length - 1) line(cords, centerX, apexY, x, barY, "cord");
        if (i > 0) line(bar, barXs[i - 1], barY, x, barY, "bar");
      });
      layout.bar = [...barXs.map((x) => [x, barY]), [centerX, apexY]];
      for (const tube of tubes) {
        line(cords, tube.x, barY, tube.x, tube.top, "cord");
        const element = line(tubeGroup, tube.x, tube.top, tube.x, tube.top + tube.length, "tube");
        element.setAttribute("stroke-width", String(this.chime.diameter));
        element.style.setProperty("--pitch", String(count > 1 ? tube.index / (count - 1) : 0));
        line(shine, tube.x, tube.top, tube.x, tube.top + tube.length, "shine");
      }
      for (const bead of beads) {
        line(cords, bead.x, barY, bead.x, bead.y, "cord");
        const circle = document.createElementNS(SVG_NS5, "circle");
        circle.setAttribute("cx", round(bead.x));
        circle.setAttribute("cy", round(bead.y));
        circle.setAttribute("r", String(this.chime.beadRadius));
        circle.setAttribute("class", "bead");
        beadGroup.append(circle);
      }
      line(cords, middle.x, middle.y, sailTop.x, sailTop.y, "cord");
      const polygon = document.createElementNS(SVG_NS5, "polygon");
      polygon.setAttribute("points", sail.map((point) => point.map(round).join(",")).join(" "));
      polygon.setAttribute("class", "sail-frame");
      polygon.setAttribute("fill", "none");
      polygon.setAttribute("stroke", "none");
      polygon.setAttribute("data-stiffness", "1");
      soft.append(polygon);
      const disc = document.createElementNS(SVG_NS5, "circle");
      disc.setAttribute("class", "sail");
      disc.setAttribute("r", round(sailRadius));
      disc.setAttribute("cx", round(sailTop.x));
      disc.setAttribute("cy", round(sailTop.y + sailRadius));
      svg.append(disc);
      this.sailElement = disc;
    }
    onInit() {
      super.onInit();
      const layout = this.layout;
      if (!layout) return;
      const find = (x, y) => {
        let best = this.points[0];
        let bestDistance = Infinity;
        for (const point of this.points) {
          const distance = (point.originalX - x) ** 2 + (point.originalY - y) ** 2;
          if (distance < bestDistance) {
            best = point;
            bestDistance = distance;
          }
        }
        return best;
      };
      const tubeLines = [...this.svg.querySelectorAll('[id^="Verlets-tubes"] line')];
      this.tubes = layout.tubes.map((tube, i) => ({
        index: tube.index,
        ratio: tube.ratio,
        length: tube.length,
        top: find(tube.x, tube.top),
        bottom: find(tube.x, tube.top + tube.length),
        element: tubeLines[i],
        struck: 0,
        glow: 0
      }));
      const beadCircles = [...this.svg.querySelectorAll('[id^="Beads"] circle')];
      this.beads = layout.beads.map((bead, i) => ({ point: find(bead.x, bead.y), element: beadCircles[i] }));
      this.sail = layout.sail.map(([x, y]) => find(x, y));
      this.addShape(layout.bar.map(([x, y]) => find(x, y)));
      this.svg.addEventListener("pointermove", this.onPointerMove);
      this.svg.addEventListener("pointerleave", this.onPointerLeave);
      this.addPlugin({
        init: () => {
        },
        update: () => {
        },
        unload: () => {
          this.svg?.removeEventListener("pointermove", this.onPointerMove);
          this.svg?.removeEventListener("pointerleave", this.onPointerLeave);
        },
        afterConstraints: () => {
          this.strumTubes();
          this.collide();
        }
      });
    }
    update() {
      super.update();
      for (const bead of this.beads) {
        bead.element.setAttribute("cx", String(Math.round(bead.point.x * 10) / 10));
        bead.element.setAttribute("cy", String(Math.round(bead.point.y * 10) / 10));
      }
      if (this.sailElement && this.sail.length) {
        let x = 0;
        let y = 0;
        for (const point of this.sail) {
          x += point.x / this.sail.length;
          y += point.y / this.sail.length;
        }
        this.sailElement.setAttribute("cx", String(Math.round(x * 10) / 10));
        this.sailElement.setAttribute("cy", String(Math.round(y * 10) / 10));
      }
    }
    onPointerMove = (event) => {
      this.pointer = General.svgPoint(this.svg, event.clientX, event.clientY);
    };
    onPointerLeave = () => {
      this.pointer = this.lastPointer = null;
    };
    /** The pointer's path since the last frame knocks any tube or bead it crosses. */
    strumTubes() {
      const from = this.lastPointer;
      const to = this.pointer;
      this.lastPointer = to ? { ...to } : null;
      if (!this.strum || !from || !to || this.strumPaused()) return;
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const speed = Math.hypot(dx, dy);
      if (speed < 0.5) return;
      const push = Math.min(1, 5 / speed) * 0.35;
      for (const tube of this.tubes) {
        const t = _WindChimeScene.crossing(from.x, from.y, to.x, to.y, tube.top.x, tube.top.y, tube.bottom.x, tube.bottom.y);
        if (t === null) continue;
        _WindChimeScene.nudge(tube.top, dx * push * (1 - t), dy * push * (1 - t));
        _WindChimeScene.nudge(tube.bottom, dx * push * t, dy * push * t);
        this.strike(tube, Math.min(speed * 0.08, 3));
      }
      for (const bead of this.beads) {
        const [, distance] = _WindChimeScene.closestOnSegment(bead.point.x, bead.point.y, from.x, from.y, to.x, to.y);
        if (distance < this.chime.beadRadius) _WindChimeScene.nudge(bead.point, dx * push, dy * push);
      }
    }
    /** Keeps beads and tubes from passing through each other, and rings the tubes they knock. */
    collide() {
      const { diameter, beadRadius } = this.chime;
      const touching = /* @__PURE__ */ new Set();
      this.tubes.forEach((tube, i) => {
        this.beads.forEach((bead, j) => {
          if (this.beadHitsTube(bead.point, tube, beadRadius + diameter / 2)) touching.add(`b${j}t${i}`);
        });
        for (let k = i + 1; k < this.tubes.length; k++) {
          if (this.tubesHit(tube, this.tubes[k], diameter)) touching.add(`t${i}t${k}`);
        }
      });
      this.touching = touching;
    }
    beadHitsTube(bead, tube, reach) {
      const [t, distance, cx, cy] = _WindChimeScene.closestOnSegment(bead.x, bead.y, tube.top.x, tube.top.y, tube.bottom.x, tube.bottom.y);
      if (distance >= reach) return false;
      const nx = distance ? (bead.x - cx) / distance : 1;
      const ny = distance ? (bead.y - cy) / distance : 0;
      const key = `b${this.beads.findIndex((b) => b.point === bead)}t${this.tubes.indexOf(tube)}`;
      this.separate([[bead, 0.75]], [[tube.top, 0.25 * (1 - t)], [tube.bottom, 0.25 * t]], nx, ny, reach - distance, tube, key);
      return true;
    }
    tubesHit(a, b, reach) {
      const [s, t, ax, ay, bx, by] = _WindChimeScene.closestBetweenSegments(
        a.top.x,
        a.top.y,
        a.bottom.x,
        a.bottom.y,
        b.top.x,
        b.top.y,
        b.bottom.x,
        b.bottom.y
      );
      const distance = Math.hypot(bx - ax, by - ay);
      if (distance >= reach) return false;
      const nx = distance ? (ax - bx) / distance : -1;
      const ny = distance ? (ay - by) / distance : 0;
      const key = `t${this.tubes.indexOf(a)}t${this.tubes.indexOf(b)}`;
      this.separate([[a.top, 0.5 * (1 - s)], [a.bottom, 0.5 * s]], [[b.top, 0.5 * (1 - t)], [b.bottom, 0.5 * t]], nx, ny, reach - distance, a, key, b);
      return true;
    }
    /**
     * Pushes two bodies apart along (nx, ny), the normal pointing from the second toward the first,
     * then trades their speed along it so they bounce. A new contact fast enough rings the tubes.
     */
    separate(first, second, nx, ny, depth, tube, key, other) {
      const velocity = (points) => {
        let total2 = 0;
        let vx = 0;
        let vy = 0;
        for (const [point, weight] of points) {
          vx += (point.x - point.oldX) * weight;
          vy += (point.y - point.oldY) * weight;
          total2 += weight;
        }
        return total2 ? [vx / total2, vy / total2] : [0, 0];
      };
      const [v1x, v1y] = velocity(first);
      const [v2x, v2y] = velocity(second);
      const closing = (v2x - v1x) * nx + (v2y - v1y) * ny;
      const total = [...first, ...second].reduce((sum, [, weight]) => sum + weight, 0) || 1;
      const bounce = closing > 0 ? closing * (1 + this.chime.bounce) : 0;
      const apply = (points, sign) => {
        for (const [point, weight] of points) {
          if (point.locked || point.down) continue;
          const scale = weight / total;
          const move = sign * depth * scale;
          point.x += nx * move;
          point.y += ny * move;
          point.oldX += nx * move - sign * nx * bounce * scale;
          point.oldY += ny * move - sign * ny * bounce * scale;
        }
      };
      apply(first, 1);
      apply(second, -1);
      if (!this.touching.has(key) && closing > this.chime.sensitivity) {
        this.strike(tube, closing);
        if (other) this.strike(other, closing);
      }
    }
    strike(tube, strength) {
      const now = performance.now();
      if (now - tube.struck < 70) return;
      tube.struck = now;
      tube.element.classList.remove("ringing");
      void tube.element.getBoundingClientRect();
      tube.element.classList.add("ringing");
      clearTimeout(tube.glow);
      tube.glow = window.setTimeout(() => tube.element.classList.remove("ringing"), 180);
      this.onStrike?.(tube, strength);
    }
    static nudge(point, dx, dy) {
      if (point.locked || point.down) return;
      point.oldX -= dx;
      point.oldY -= dy;
    }
    /** The closest point of a segment to (px, py): [t (0 to 1 along it), distance, x, y]. */
    static closestOnSegment(px, py, ax, ay, bx, by) {
      const dx = bx - ax;
      const dy = by - ay;
      const lengthSquared = dx * dx + dy * dy;
      const t = lengthSquared ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSquared)) : 0;
      const x = ax + dx * t;
      const y = ay + dy * t;
      return [t, Math.hypot(px - x, py - y), x, y];
    }
    /** The closest points of two segments: [s, t, x1, y1, x2, y2], s and t running 0 to 1 along each. */
    static closestBetweenSegments(p1x, p1y, q1x, q1y, p2x, p2y, q2x, q2y) {
      const d1x = q1x - p1x, d1y = q1y - p1y, d2x = q2x - p2x, d2y = q2y - p2y;
      const rx = p1x - p2x, ry = p1y - p2y;
      const a = d1x * d1x + d1y * d1y, e = d2x * d2x + d2y * d2y, f = d2x * rx + d2y * ry;
      const clamp = (v) => Math.max(0, Math.min(1, v));
      let s = 0;
      let t = 0;
      if (a > 1e-9 && e > 1e-9) {
        const c = d1x * rx + d1y * ry;
        const b = d1x * d2x + d1y * d2y;
        const denominator = a * e - b * b;
        s = denominator > 1e-9 ? clamp((b * f - c * e) / denominator) : 0;
        t = (b * s + f) / e;
        if (t < 0) {
          t = 0;
          s = clamp(-c / a);
        } else if (t > 1) {
          t = 1;
          s = clamp((b - c) / a);
        }
      }
      return [s, t, p1x + d1x * s, p1y + d1y * s, p2x + d2x * t, p2y + d2y * t];
    }
    /** Where along the second segment the first crosses it (0 to 1), or null. */
    static crossing(ax, ay, bx, by, cx, cy, dx, dy) {
      const rX = bx - ax, rY = by - ay, sX = dx - cx, sY = dy - cy;
      const denominator = rX * sY - rY * sX;
      if (!denominator) return null;
      const u = ((cx - ax) * rY - (cy - ay) * rX) / denominator;
      const t = ((cx - ax) * sY - (cy - ay) * sX) / denominator;
      return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? u : null;
    }
  };

  // src/plugins/Bounds.ts
  var Bounds = class extends BasePlugin {
    constructor(sides = {}, bounce = 0.3, friction = 0.2) {
      super();
      this.sides = sides;
      this.bounce = bounce;
      this.friction = friction;
    }
    sides;
    bounce;
    friction;
    points = [];
    box = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };
    init(scene) {
      super.init(scene);
      this.points = scene.points.filter((point) => !point.locked);
      const viewBox = scene.dom?.viewBox?.baseVal;
      if (viewBox?.width) {
        this.box = { ...this.box, left: viewBox.x, right: viewBox.x + viewBox.width, bottom: viewBox.y + viewBox.height };
      }
      this.box = { ...this.box, ...this.sides };
    }
    // Runs after the sticks are solved, so nothing is drawn past a wall.
    afterConstraints = () => {
      const { left, top, right, bottom } = this.box;
      const keep = 1 - this.friction;
      for (const point of this.points) {
        if (point.y > bottom) this.hit(point, "y", bottom, "x", keep);
        else if (point.y < top) this.hit(point, "y", top, "x", keep);
        if (point.x < left) this.hit(point, "x", left, "y", keep);
        else if (point.x > right) this.hit(point, "x", right, "y", keep);
      }
    };
    hit(point, axis, wall, along, keep) {
      const old = axis === "x" ? "oldX" : "oldY";
      const oldAlong = along === "x" ? "oldX" : "oldY";
      const speed = point[axis] - point[old];
      point[axis] = wall;
      point[old] = wall + speed * this.bounce;
      point[oldAlong] = point[along] - (point[along] - point[oldAlong]) * keep;
    }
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

  // src/plugins/Breeze.ts
  var Breeze = class extends BasePlugin {
    points = [];
    /** Push toward +x each frame; negative blows the other way. */
    strength = 0.014;
    /** 0 to 2: how strong the wave crests are compared with the calm air between them. */
    gust = 1;
    /** How fast the waves travel across, in wavelengths per frame. */
    speed = 5e-3;
    /** Waves per SVG unit: higher values make shorter waves, closer together. */
    scale = 15e-4;
    /** Share of the push that goes up and down as well, so tips bob a little. */
    lift = 0.2;
    /** Extra wind for some points, such as the tips of blades: their force is multiplied by this (default 1). */
    gain = /* @__PURE__ */ new Map();
    time = Math.random() * 100;
    init(scene) {
      super.init(scene);
      this.points = scene.points.filter((point) => !point.locked);
    }
    update() {
      const step = BaseScene.currentTimeStep;
      const sign = Math.sign(this.strength) || 1;
      for (const point of this.points) {
        const x = point.originalX * this.scale;
        const phase = (x - this.time * sign) * Math.PI * 2;
        const crest = Math.pow((1 + Math.sin(phase)) / 2, 2);
        const ripple = 1 + improvedNoise.noise(x * 2, 0.5, this.time * 0.5) * 0.3;
        const swell = (0.25 + this.gust * 2 * crest) * ripple;
        const push = this.strength * swell * step * (this.gain.get(point) ?? 1);
        const bob = improvedNoise.noise(x * 6 + 7, point.originalY * this.scale, this.time * 2) * this.lift;
        point.force(push, Math.abs(push) * bob);
      }
      this.time += this.speed;
    }
  };

  // src/plugins/Cutter.ts
  var Cutter = class extends BasePlugin {
    enabled = true;
    svg = null;
    last = null;
    pending = [];
    init(scene) {
      super.init(scene);
      this.svg = scene.dom;
      if (!this.svg) return;
      this.svg.style.touchAction = "none";
      this.svg.addEventListener("pointerdown", this.onPointerDown);
      window.addEventListener("pointermove", this.onPointerMove);
      window.addEventListener("pointerup", this.onPointerUp);
      window.addEventListener("pointercancel", this.onPointerUp);
    }
    unload = () => {
      this.svg?.removeEventListener("pointerdown", this.onPointerDown);
      window.removeEventListener("pointermove", this.onPointerMove);
      window.removeEventListener("pointerup", this.onPointerUp);
      window.removeEventListener("pointercancel", this.onPointerUp);
    };
    position(event) {
      return General.svgPoint(this.svg, event.clientX, event.clientY);
    }
    onPointerDown = (event) => {
      if (!this.enabled) return;
      this.last = this.position(event);
      event.preventDefault();
    };
    onPointerMove = (event) => {
      if (!this.last) return;
      const next = this.position(event);
      this.pending.push([this.last.x, this.last.y, next.x, next.y]);
      this.last = next;
    };
    onPointerUp = () => this.last = null;
    update = () => {
      if (!this.pending.length) return;
      for (const stick of this.scene.sticks) {
        if (this.pending.some(([x1, y1, x2, y2]) => stick.intersects(x1, y1, x2, y2))) stick.torn = true;
      }
      this.pending = [];
    };
  };

  // src/plugins/Grab.ts
  var Grab = class extends BasePlugin {
    enabled = true;
    /** How close, in SVG units, the pointer must be to pick up a point. */
    radius = 24;
    svg = null;
    held = null;
    target = { x: 0, y: 0 };
    previous = { x: 0, y: 0 };
    lastTarget = { x: 0, y: 0 };
    constructor(radius) {
      super();
      if (radius) this.radius = radius;
    }
    init(scene) {
      super.init(scene);
      this.svg = scene.dom;
      if (!this.svg) return;
      this.svg.style.touchAction = "none";
      this.svg.style.cursor = "grab";
      this.svg.addEventListener("pointerdown", this.onPointerDown);
      window.addEventListener("pointermove", this.onPointerMove);
      window.addEventListener("pointerup", this.onPointerUp);
      window.addEventListener("pointercancel", this.onPointerUp);
    }
    unload = () => {
      this.release();
      this.svg?.removeEventListener("pointerdown", this.onPointerDown);
      window.removeEventListener("pointermove", this.onPointerMove);
      window.removeEventListener("pointerup", this.onPointerUp);
      window.removeEventListener("pointercancel", this.onPointerUp);
    };
    position(event) {
      return General.svgPoint(this.svg, event.clientX, event.clientY);
    }
    onPointerDown = (event) => {
      if (!this.enabled) return;
      const at = this.position(event);
      let best = null;
      let bestDistance = this.radius * this.radius;
      for (const point of this.scene.points) {
        const distance = (point.x - at.x) ** 2 + (point.y - at.y) ** 2;
        if (!point.locked && distance < bestDistance) {
          best = point;
          bestDistance = distance;
        }
      }
      if (!best) return;
      this.held = best;
      best.down = true;
      this.target = at;
      this.previous = { ...at };
      this.lastTarget = { ...at };
      if (this.svg) this.svg.style.cursor = "grabbing";
      event.preventDefault();
    };
    onPointerMove = (event) => {
      if (this.held) this.target = this.position(event);
    };
    onPointerUp = () => this.release();
    release() {
      const point = this.held;
      if (!point) return;
      point.down = false;
      point.oldX = point.x - (this.target.x - this.previous.x);
      point.oldY = point.y - (this.target.y - this.previous.y);
      this.held = null;
      if (this.svg) this.svg.style.cursor = "grab";
    }
    update = () => {
      if (!this.held) return;
      this.previous = { ...this.lastTarget };
      this.lastTarget = { ...this.target };
      this.place();
    };
    // Snap back to the pointer after the sticks are solved, so the held point never lags.
    afterConstraints = () => this.place();
    place() {
      const point = this.held;
      if (!point) return;
      point.x = this.target.x;
      point.y = this.target.y;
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

  // src/plugins/HomePull.ts
  var HomePull = class extends BasePlugin {
    points = [];
    /** Spring strength toward home. 0 turns the pull off. */
    strength = 2e-3;
    /** How far, in SVG units, the noise can move a point's home. */
    noise = 6;
    /** Spatial scale of the noise: higher values make neighbouring points move more independently. */
    zoom = 0.01;
    /** How fast the noise field changes. */
    speed = 6e-3;
    offsetZ = Math.random() * 100;
    constructor(options = {}) {
      super();
      Object.assign(this, options);
    }
    init(scene) {
      super.init(scene);
      this.points = scene.points.filter((point) => !point.locked);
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
    onMouseMove = (event) => this.moveTo(event.clientX, event.clientY, event.pageX, event.pageY);
    // SVG coordinates under the pointer, allowing for any viewBox offset or scale.
    moveTo(clientX, clientY, pageX, pageY) {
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
    onTouchMove = (event) => {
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
        if (dx * dx + dy * dy < 1e4) point.force(dx * amount, dy * amount);
      }
    };
  };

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

  // src/plugins/RotatingBox.ts
  var RotatingBox = class extends BasePlugin {
    constructor(cx = 0, cy = 0, width = 800, height = 600, spin = 5e-3, bounce = 0.2, friction = 0.6, element = null) {
      super();
      this.cx = cx;
      this.cy = cy;
      this.width = width;
      this.height = height;
      this.spin = spin;
      this.bounce = bounce;
      this.friction = friction;
      this.element = element;
    }
    cx;
    cy;
    width;
    height;
    spin;
    bounce;
    friction;
    element;
    points = [];
    /** Turned so far, in radians. */
    angle = 0;
    init(scene) {
      super.init(scene);
      this.points = scene.points.filter((point) => !point.locked);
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
        const wallX = -this.spin * (y - this.cy);
        const wallY = this.spin * (x - this.cx);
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
      const degrees = Math.round(this.angle * 180 / Math.PI * 100) / 100;
      rect.setAttribute("transform", `translate(${this.cx} ${this.cy}) rotate(${degrees})`);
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
    /** Extra wind for some points, such as a sail: their force is multiplied by this (default 1). */
    gain = /* @__PURE__ */ new Map();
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
        const gain = this.gain.get(point) ?? 1;
        point.force(
          improvedNoise.noise(x, y, this.offsetZ) * strength * gain,
          improvedNoise.noise(x + 1, y, this.offsetZ) * strength * gain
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
    examples: { ClothScene, ColorPaperScene, ColorSvgScene, GenerativeSvgScene, GrassScene, JellyTextScene, PlotterTextScene, WindChimeScene },
    paperjs: { Point: Point3, Scene: Scene2, StickLink: StickLink2 },
    plugins: { BasePlugin, Bounds, Breeze, Cutter, Grab, Gravity, HomePull, MousePull, NoiseWarp, RotatingBox, SoftBodyCollide, StatWrapper, Wind },
    svg: { Path, Point: Point2, PolyLine, Scene, StickLink },
    util: { Color, General, ImprovedNoise, PlotterFont, QuadTree },
    verlet: { Point, RubberPoint, Stick, Shape }
  });
})();
