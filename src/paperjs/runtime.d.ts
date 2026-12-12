// Shape of the optional Paper.js runtime used by the experimental renderer.
interface PaperPoint {
  x: number;
  y: number;
}

interface PaperSegment {
  point: PaperPoint;
}

interface PaperItem {
  name: string;
  type: string;
  position: PaperPoint;
  children: PaperItem[];
  segments?: PaperSegment[];
  fillColor: string;
  strokeColor: string;
  remove(): void;
}

interface PaperGroup extends PaperItem {
  addChild(item: PaperItem): void;
  rotate(angle: number, center: PaperPoint): void;
}

interface PaperProject {
  importSVG(svg: Element): PaperItem;
}

interface PaperView {
  draw(): void;
}

declare const paper: {
  setup(canvas: HTMLCanvasElement): void;
  project: PaperProject;
  view: PaperView;
  Point: new (x: number, y: number) => PaperPoint;
  Size: new (width: number, height: number) => object;
  Group: new () => PaperGroup;
  Path: {
    Circle: new (center: PaperPoint, radius: number) => PaperItem;
    Rectangle: new (point: PaperPoint, size: object) => PaperItem;
  };
};
