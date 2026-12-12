const EXCEPTIONS_ROUTE = '/captain/inventory/exceptions';
const SCANNER = '#scanWaybillInput';
const MODAL = 'dialog[open], [role="dialog"][aria-modal="true"]';
const HIDDEN = '[hidden], [inert], [aria-hidden="true"]';

interface ExceptionsScanFocus {
  readonly refresh: () => void;
  readonly dispose: () => void;
}

/** Restore the Console's own scanner focus only after a manually started scan. */
export function createExceptionsScanFocus(page: Document): ExceptionsScanFocus {
  const view = page.defaultView;
  if (!view) return { refresh: () => undefined, dispose: () => undefined };

  const isExceptions = (): boolean => {
    const path = view.location.pathname;
    return path === EXCEPTIONS_ROUTE || path === `${EXCEPTIONS_ROUTE}/`;
  };
  const resolve = (): HTMLInputElement | undefined => findScanner(page, view);
  const hasNeutralFocus = (): boolean =>
    page.activeElement === page.body || page.activeElement === page.documentElement;

  let route: AbortController | undefined;
  let scanner: HTMLInputElement | undefined;
  let pending: number | undefined;
  let disposed = false;

  const restore = (): void => {
    pending = undefined;
    if (!scanner || !isExceptions() || page.hidden || !page.hasFocus() || !hasNeutralFocus())
      return;
    if ([...page.querySelectorAll(MODAL)].some((modal) => isVisible(modal, view))) return;
    const candidate = resolve();
    if (!candidate) return;
    scanner = candidate;
    scanner.focus({ preventScroll: true });
  };

  const schedule = (): void => {
    if (scanner && pending === undefined) pending = view.setTimeout(restore, 0);
  };
  const observer = new view.MutationObserver(() => {
    if (hasNeutralFocus()) schedule();
  });

  const release = (): void => {
    scanner = undefined;
    observer.disconnect();
    if (pending !== undefined) view.clearTimeout(pending);
    pending = undefined;
  };

  const onKeydown = (event: KeyboardEvent): void => {
    if (!isExceptions()) return;
    if (event.key === 'Tab') release();
    if (!isScanEnter(event) || event.target !== page.activeElement) return;
    const candidate = resolve();
    if (!candidate || event.target !== candidate || !candidate.value.trim()) return;
    scanner = candidate;
    observer.observe(page.documentElement, {
      subtree: true,
      childList: true,
      attributeFilter: [
        'disabled',
        'readonly',
        'hidden',
        'inert',
        'aria-hidden',
        'open',
        'aria-modal',
        'role',
        'id',
        'type',
        'class',
        'style',
      ],
    });
    // Native handlers can blur immediately and re-enable the same input in a later render.
    schedule();
  };

  const onFocusin = (event: FocusEvent): void => {
    if (!scanner || event.target === scanner || hasNeutralFocus()) return;
    const candidate = resolve();
    if (candidate && event.target === candidate) scanner = candidate;
    else if (!(event.target instanceof view.Element && event.target.closest(MODAL))) release();
  };

  const attach = (signal: AbortSignal): void => {
    const capture = { signal, capture: true, passive: true };
    page.addEventListener('keydown', onKeydown, capture);
    page.addEventListener('focusin', onFocusin, capture);
    page.addEventListener(
      'focusout',
      (event) => {
        if (event.target === scanner) schedule();
      },
      capture,
    );
    page.addEventListener(
      'pointerdown',
      (event) => {
        if (scanner && event.target !== scanner && event.target !== resolve()) release();
      },
      capture,
    );
    page.addEventListener('visibilitychange', schedule, { signal });
    view.addEventListener('focus', schedule, { signal });
  };

  const leave = (): void => {
    release();
    route?.abort();
    route = undefined;
  };
  const refresh = (): void => {
    if (disposed) return;
    if (!isExceptions()) {
      leave();
    } else if (!route) {
      route = new view.AbortController();
      attach(route.signal);
    }
  };
  const dispose = (): void => {
    disposed = true;
    leave();
  };

  refresh();
  return { refresh, dispose };
}

function isScanEnter(event: KeyboardEvent): boolean {
  return (
    event.key === 'Enter' &&
    !event.isComposing &&
    !event.repeat &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey
  );
}

function findScanner(
  page: Document,
  view: Window & typeof globalThis,
): HTMLInputElement | undefined {
  const matches = page.querySelectorAll(SCANNER);
  const [candidate] = matches;
  // The updated Console gives the input an ID but does not guarantee a name.
  if (matches.length !== 1 || !(candidate instanceof view.HTMLInputElement)) return undefined;
  if (candidate.type !== 'text' || candidate.matches(':disabled') || candidate.readOnly)
    return undefined;
  return isVisible(candidate, view) ? candidate : undefined;
}

function isVisible(element: Element, view: Window): boolean {
  if (element.closest(HIDDEN) || element.getClientRects().length === 0) return false;
  return view.getComputedStyle(element).visibility === 'visible';
}
