// Paste into DevTools on the authenticated Valmo DRS page BEFORE triggering
// Valmo's native Print Label action. It observes the page and print iframes,
// then logs a sanitized structure/style/dimensions capture when a label appears.
// It does not read text values, cookies, tokens, canvas pixels, or barcode data.
(() => {
  const ROOT_SELECTOR =
    '.rvp-label-legacy, .rvp-label-ecom, [data-slot="label-v2"]';
  const cssProperties = [
    'display', 'position', 'box-sizing', 'width', 'height', 'min-width',
    'min-height', 'max-width', 'max-height', 'padding', 'margin', 'gap',
    'flex-direction', 'flex-wrap', 'flex-basis', 'align-items',
    'justify-content', 'font-family', 'font-size', 'font-weight', 'line-height',
    'color', 'background-color', 'transform', 'page-break-after', 'break-after',
  ];
  let finished = false;
  const observers = [];
  const timeoutId = window.setTimeout(() => {
    if (!finished) {
      cleanup();
      console.warn('Native RVP capture timed out; trigger native print before timeout.');
    }
  }, 120_000);

  const describeRoot = (root) => {
    const elements = [root, ...root.querySelectorAll('*')];
    return elements.map((element) => {
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      const node = {
        tag: element.tagName.toLowerCase(),
        classes: [...element.classList],
        attributes: [...element.attributes]
          .filter(({ name }) => name.startsWith('data-') || name === 'class')
          .map(({ name, value }) => [name, value]),
        rect: {
          x: Math.round(rect.x * 100) / 100,
          y: Math.round(rect.y * 100) / 100,
          width: Math.round(rect.width * 100) / 100,
          height: Math.round(rect.height * 100) / 100,
        },
        styles: Object.fromEntries(cssProperties.map((property) => [
          property,
          style.getPropertyValue(property),
        ])),
      };
      if (element instanceof HTMLCanvasElement) {
        node.canvas = {
          width: element.width,
          height: element.height,
          cssWidth: style.width,
          cssHeight: style.height,
        };
      }
      if (element instanceof HTMLImageElement) {
        node.image = {
          naturalWidth: element.naturalWidth,
          naturalHeight: element.naturalHeight,
          cssWidth: style.width,
          cssHeight: style.height,
          complete: element.complete,
        };
      }
      return node;
    });
  };

  const scanDocument = (doc) => {
    if (!doc || finished) return false;
    const roots = [...doc.querySelectorAll(ROOT_SELECTOR)].filter((root) => {
      const rect = root.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return false;
      const images = [...root.querySelectorAll('img')];
      return images.every((image) => image.complete && image.naturalWidth > 0);
    });
    if (roots.length === 0) return false;

    finished = true;
    const capture = {
      schema: 'valmo-native-rvp-structure-v1',
      route: location.pathname,
      viewport: { width: innerWidth, height: innerHeight },
      devicePixelRatio,
      pageStyleRules: [...doc.styleSheets].flatMap((sheet) => {
        try {
          return [...sheet.cssRules]
            .filter((rule) => rule.cssText.includes('@page'))
            .map((rule) => rule.cssText.replace(/url\([^)]*\)/g, 'url([redacted])'));
        } catch {
          return [];
        }
      }),
      labels: roots.map((root) => ({
        variant: root.matches('.rvp-label-legacy')
          ? 'legacy'
          : root.matches('.rvp-label-ecom')
            ? 'ecom'
            : 'label-v2',
        nodes: describeRoot(root),
      })),
    };
    cleanup();
    console.log('SANITIZED_NATIVE_RVP_CAPTURE');
    console.log(JSON.stringify(capture, null, 2));
    return true;
  };

  const watchDocument = (doc) => {
    if (!doc?.documentElement || scanDocument(doc)) return;
    const observer = new MutationObserver(() => scanDocument(doc));
    observer.observe(doc.documentElement, { childList: true, subtree: true });
    observers.push(observer);
  };

  const scanFrames = () => {
    for (const frame of document.querySelectorAll('iframe')) {
      try {
        watchDocument(frame.contentDocument);
      } catch {
        // Cross-origin frames are intentionally ignored.
      }
    }
  };

  function cleanup() {
    window.clearTimeout(timeoutId);
    for (const observer of observers) observer.disconnect();
    observers.length = 0;
    document.removeEventListener('load', scanFrames, true);
  }

  watchDocument(document);
  const frameObserver = new MutationObserver(scanFrames);
  frameObserver.observe(document.documentElement, { childList: true, subtree: true });
  observers.push(frameObserver);
  document.addEventListener('load', scanFrames, true);
  scanFrames();
  console.info('Native RVP capture armed for 120 seconds. Trigger Valmo native Print Label now.');
})();
