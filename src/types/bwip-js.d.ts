// src/types/bwip-js.d.ts
declare module 'bwip-js/browser' {
  interface RenderOptions {
    readonly bcid: 'code128' | 'datamatrix';
    readonly text: string;
    readonly scale: number;
    readonly height?: number;
    readonly includetext: boolean;
    readonly textxalign: 'center';
    readonly rotate?: 'N' | 'R' | 'L' | 'I';
  }

  interface Code128RawResult {
    readonly sbs: number[];
  }

  interface DataMatrixRawResult {
    readonly pixx: number;
  }

  export function toCanvas(
    canvas: HTMLCanvasElement,
    options: RenderOptions,
  ): HTMLCanvasElement;
  export interface DrawingContext {
    init(width: number, height: number): void;
  }
  export function toSVG(options: RenderOptions): string;
  export function drawingSVG(): DrawingContext;
  export function raw(
    options: RenderOptions,
  ): Array<Code128RawResult | DataMatrixRawResult>;
  const bwipjs: {
    toCanvas(canvas: HTMLCanvasElement, options: RenderOptions): HTMLCanvasElement;
    toSVG(options: RenderOptions): string;
    raw(options: RenderOptions): Array<Code128RawResult | DataMatrixRawResult>;
  };
  export default bwipjs;
}
