export interface HSV {
  h: number;
  s: number;
  v: number;
}

export class Color {
  static hexToRgb(color: string | readonly (string | number)[]): [number, number, number] {
    const values = typeof color === "string" ? color.match(/\w\w/g) ?? [] : color;
    return [Number("0x" + values[0]), Number("0x" + values[1]), Number("0x" + values[2])];
  }

  static componentToHex(component: number) {
    return component.toString(16).padStart(2, "0");
  }

  static rgbToHex(r: number, g: number, b: number) {
    return "#" + this.componentToHex(r) + this.componentToHex(g) + this.componentToHex(b);
  }

  static hsvToHex(hsv: HSV): string;
  static hsvToHex(hue: number, saturation: number, value: number): string;
  static hsvToHex(hue: HSV | number, saturation?: number, value?: number) {
    const { h, s, v } = typeof hue === "object" ? hue : { h: hue, s: saturation!, v: value! };
    const index = Math.floor(h * 6);
    const f = h * 6 - index;
    const p = v * (1 - s);
    const q = v * (1 - f * s);
    const t = v * (1 - (1 - f) * s);
    const sectors = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]];
    const [r, g, b] = sectors[index % 6] ?? [NaN, NaN, NaN];
    return this.rgbToHex(Math.floor(r * 255), Math.floor(g * 255), Math.floor(b * 255));
  }
}
