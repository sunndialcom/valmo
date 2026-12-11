import { describe, expect, it, vi } from 'vitest';
import { mountPrintSurface, printCurrentPage } from '~/core/repositories/browser-print-window';

describe('native-equivalent iframe print surface', () => {
  it('links the bundled Valmo V2 CSS before label-specific page styles', () => {
    const surface = mountPrintSurface(document, {
      html: '<section data-slot="label-v2"></section>',
      styles: ['@page { size: 3in 4in; margin: 10px; }'],
    });
    const frameDocument = surface.iframe.contentDocument;
    const stylesheet = frameDocument?.querySelector<HTMLLinkElement>(
      '[data-valmo-v2-stylesheet]',
    );
    const styles = [...(frameDocument?.head.querySelectorAll('style') ?? [])];

    expect(stylesheet).not.toBeNull();
    expect(stylesheet?.rel).toBe('stylesheet');
    expect(styles[0]?.textContent).toContain('page-break-after');
    expect(styles[1]?.textContent).toContain('@page { size: 3in 4in; margin: 10px; }');
    surface.restore();
  });

  it('prints through the iframe content window and cleans up', async () => {
    const surface = mountPrintSurface(document, '<section class="valmo-label-page">Label</section>');
    const frameWindow = surface.iframe.contentWindow;
    expect(frameWindow).not.toBeNull();
    const print = vi.spyOn(frameWindow as Window, 'print').mockImplementation(() => undefined);
    printCurrentPage(surface, window);
    await new Promise((resolve) => window.setTimeout(resolve, 110));
    surface.iframe.contentDocument
      ?.querySelector('[data-valmo-v2-stylesheet]')
      ?.dispatchEvent(new Event('load'));
    await new Promise((resolve) => window.setTimeout(resolve, 20));
    expect(document.querySelector('[data-valmo-print-iframe]')).not.toBeNull();
    expect(print).toHaveBeenCalledOnce();
    frameWindow?.dispatchEvent(new Event('afterprint'));
    expect(document.querySelector('[data-valmo-print-iframe]')).toBeNull();
    print.mockRestore();
  });
});
