interface Window {
  requestAnimFrame(callback: FrameRequestCallback, element?: Element | null): number;
  webkitRequestAnimationFrame?: typeof requestAnimationFrame;
  mozRequestAnimationFrame?: typeof requestAnimationFrame;
  oRequestAnimationFrame?: typeof requestAnimationFrame;
  msRequestAnimationFrame?: typeof requestAnimationFrame;
}

// The example pages provide jQuery 1.9 and Stats as classic scripts.
interface JQueryCollection<T> extends ArrayLike<T> {
  find(selector: string): JQueryCollection<Element>;
  load(url: string, callback: () => void): this;
  hide(): this;
  fadeIn(): this;
  height(): number;
  width(): number;
  css(property: string, value: number | string): this;
  offset(): { top: number; left: number } | undefined;
}

declare const $: {
  <T extends Element | Window>(target: T | null): JQueryCollection<T>;
  (selector: string): JQueryCollection<Element>;
  get(url: string, callback: (data: string | Document) => void): void;
};

declare class Stats {
  domElement: HTMLElement;
  begin(): void;
  end(): void;
}
