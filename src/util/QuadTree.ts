export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type QuadTreeEntry = Pick<Bounds, "x" | "y"> & Partial<Pick<Bounds, "width" | "height">>;

export class QuadTree<T extends QuadTreeEntry = QuadTreeEntry> {
  objects: T[] = [];
  nodes: QuadTree<T>[] = [];

  constructor(
    public bounds: Bounds = { x: -20, y: -20, width: 2048, height: 2048 },
    public max_objects = 5,
    public max_levels = 4,
    public level = 0,
  ) {}

  split = () => {
    const width = Math.round(this.bounds.width / 2);
    const height = Math.round(this.bounds.height / 2);
    const x = Math.round(this.bounds.x);
    const y = Math.round(this.bounds.y);
    const origins = [[x + width, y], [x, y], [x, y + height], [x + width, y + height]];
    this.nodes = origins.map(([x, y]) =>
      new QuadTree<T>({ x, y, width, height }, this.max_objects, this.max_levels, this.level + 1),
    );
  };

  getIndex = (rect: QuadTreeEntry) => {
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

  insert = (rect: T): void => {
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

  find = (rect: Bounds): T[] => this.retrieve(rect).filter(({ x, y }) =>
    x >= rect.x && y >= rect.y && x < rect.x + rect.width && y < rect.y + rect.height,
  );

  retrieve = (rect: QuadTreeEntry): T[] => {
    if (!this.nodes.length) return this.objects;
    const index = this.getIndex(rect);
    if (index !== -1) return this.objects.concat(this.nodes[index].retrieve(rect));
    return this.objects.concat(this.nodes.flatMap(node => node.retrieve(rect)));
  };

  clear() {
    this.objects = [];
    for (const node of this.nodes) node.clear();
    this.nodes = [];
  }
}
