export const RAD_2_DEG = 180 / Math.PI;

export class General {
  static randomSeed = 1;

  static copyObject<T extends object>(from: T, to: object) {
    for (const key in from) {
      Object.assign(to, { [key]: from[key] });
    }
  }

  static propertyById<T extends object>(object: T, index: number): T[keyof T] | undefined {
    let i = 0;
    for (const key in object) {
      if (i++ === index) return object[key];
    }
  }

  /** Converts a client (viewport) position into the SVG's own user coordinates. */
  static svgPoint(svg: SVGSVGElement, clientX: number, clientY: number) {
    const matrix = svg.getScreenCTM();
    if (!matrix) return { x: clientX, y: clientY };
    const point = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
    return { x: point.x, y: point.y };
  }

  static randomFromSeed() {
    const x = Math.sin(this.randomSeed++) * 10000;
    return x - Math.floor(x);
  }

  static randomPropery<T extends object>(object: T): T[keyof T] | undefined {
    let count = 0;
    let result: keyof T | undefined;
    for (const key in object) {
      if (Math.random() < 1 / ++count) result = key;
    }
    return result === undefined ? undefined : object[result];
  }

  static copyToNewObject<T extends object>(from: T): T {
    const to = {} as T;
    this.copyObject(from, to);
    return to;
  }

  static objectPropertyLength(object: object) {
    let count = 0;
    for (const key in object) count++;
    return count;
  }

  static randomFromArray<T>(array: readonly T[]): T | undefined {
    return array[Math.floor(Math.random() * array.length)];
  }

  static randomFromRange(start: number, end: number) {
    return start + Math.random() * (end - start);
  }
}
