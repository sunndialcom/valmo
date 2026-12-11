// src/core/repositories/browser-print-window.ts
import valmoV2StylesUrl from '~/assets/valmo-v2-captured.css?url';
export interface PrintSurface {
  readonly iframe: HTMLIFrameElement;
  restore(): void;
}

const PRINT_IFRAME_ATTRIBUTE = 'data-valmo-print-iframe';
const PRINT_DOCUMENT_STYLES = `
  html, body { margin: 0; padding: 0; background: #fff; }
  [data-valmo-native-label] {
    page-break-after: always;
    break-after: page;
  }
  [data-valmo-native-label]:last-child {
    page-break-after: auto;
    break-after: auto;
  }
`;

export interface NativePrintDocument {
  readonly html: string;
  readonly styles: readonly string[];
}

export const mountPrintSurface = (
  document: Document,
  content: NativePrintDocument | string,
): PrintSurface => {
  document.querySelector<HTMLIFrameElement>(`[${PRINT_IFRAME_ATTRIBUTE}]`)?.remove();
  const iframe = document.createElement('iframe');
  iframe.setAttribute(PRINT_IFRAME_ATTRIBUTE, 'true');
  iframe.title = 'Valmo label print preview';
  iframe.style.position = 'fixed';
  iframe.style.width = '1px';
  iframe.style.height = '1px';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  document.body.append(iframe);

  const frameDocument = iframe.contentDocument;
  if (!frameDocument) {
    iframe.remove();
    throw new Error('The print document could not be created.');
  }
  const native = typeof content === 'string' ? { html: content, styles: [] } : content;
  frameDocument.open();
  frameDocument.write(`<!doctype html><html><head><title>Valmo Labels</title><link rel="stylesheet" href="${valmoV2StylesUrl}" data-valmo-v2-stylesheet><style>${PRINT_DOCUMENT_STYLES}</style>${native.styles.map((style) => `<style>${style}</style>`).join('')}</head><body>${native.html}</body></html>`);
  frameDocument.close();

  let restored = false;
  const restore = (): void => {
    if (restored) return;
    restored = true;
    iframe.remove();
  };
  return { iframe, restore };
};

export const printCurrentPage = (surface: PrintSurface, windowObject: Window = window): void => {
  const frameWindow = surface.iframe.contentWindow;
  const frameDocument = surface.iframe.contentDocument;
  if (!frameWindow || !frameDocument) {
    surface.restore();
    throw new Error('The print frame did not load.');
  }

  let printStarted = false;
  const waitForV2Stylesheet = async (): Promise<void> => {
    const stylesheet = frameDocument.querySelector<HTMLLinkElement>(
      '[data-valmo-v2-stylesheet]',
    );
    if (stylesheet?.sheet) return;
    await new Promise<void>((resolve) => {
      stylesheet?.addEventListener('load', () => resolve(), { once: true });
      stylesheet?.addEventListener('error', () => resolve(), { once: true });
      windowObject.setTimeout(resolve, 2_000);
    });
    await frameDocument.fonts?.ready;
  };
  const printWhenReady = async (): Promise<void> => {
    if (printStarted || !surface.iframe.isConnected) return;
    await waitForV2Stylesheet();
    await frameDocument.fonts?.ready;
    const images = Array.from(frameDocument.images);
    await Promise.all(images.map((image) => {
      if (image.complete) return Promise.resolve();
      return new Promise<void>((resolve) => {
        image.addEventListener('load', () => resolve(), { once: true });
        image.addEventListener('error', () => resolve(), { once: true });
      });
    }));
    if (printStarted || !surface.iframe.isConnected) return;
    printStarted = true;
    frameWindow.focus();
    frameWindow.print();
  };

  frameWindow.addEventListener('afterprint', surface.restore, { once: true });
  surface.iframe.addEventListener('load', () => {
    void printWhenReady();
  }, { once: true });
  windowObject.setTimeout(() => {
    void printWhenReady();
  }, 100);
  windowObject.setTimeout(surface.restore, 30_000);
};
