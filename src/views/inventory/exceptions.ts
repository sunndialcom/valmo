const EXCEPTIONS_ROUTE = '/captain/inventory/exceptions';
const SCANNER = '#scanWaybillInput';
const MODAL = 'dialog[open], [role="dialog"][aria-modal="true"]';
const HIDDEN = '[hidden], [inert], [aria-hidden="true"]';

interface ExceptionsScanFocus {
  readonly refresh: () => void;
  readonly dispose: () => void;
}

/** Keep the scanner focused once clicked until the user clicks away or tabs out. */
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
  let submittedBy: HTMLButtonElement | undefined;
  let disposed = false;

  const restore = (): void => {
    pending = undefined;
    if (!scanner || !isExceptions() || page.hidden || !page.hasFocus()) return;
    if (!hasNeutralFocus() && page.activeElement !== submittedBy) return;
    if ([...page.querySelectorAll(MODAL)].some((modal) => isVisible(modal, view))) return;
    const candidate = resolve();
    if (!candidate) return;
    scanner = candidate;
    submittedBy = undefined;
    scanner.focus({ preventScroll: true });
  };

  const schedule = (): void => {
    if (scanner && pending === undefined) pending = view.setTimeout(restore, 0);
  };
  const observer = new view.MutationObserver(() => {
    if (hasNeutralFocus() || page.activeElement === submittedBy) schedule();
  });

  const release = (): void => {
    scanner = undefined;
    submittedBy = undefined;
    observer.disconnect();
    if (pending !== undefined) view.clearTimeout(pending);
    pending = undefined;
  };

  const arm = (candidate: HTMLInputElement): void => {
    if (scanner === candidate) return;
    scanner = candidate;
    submittedBy = undefined;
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
  };

  const onKeydown = (event: KeyboardEvent): void => {
    if (!isExceptions()) return;
    if (event.key === 'Tab') {
      release();
      return;
    }
    if (!scanner || !isScanEnter(event) || event.target !== page.activeElement) return;
    const candidate = resolve();
    if (!candidate || event.target !== candidate || !candidate.value.trim()) return;
    schedule();
  };

  const getScanButton = (target: EventTarget | null): HTMLButtonElement | undefined => {
    if (!(target instanceof view.Element)) return undefined;
    const button = target.closest('button');
    if (button?.textContent?.trim() !== 'Scan' && button?.ariaLabel !== 'Scan') return undefined;
    return button && scanner && button.parentElement?.contains(scanner) ? button : undefined;
  };

  const onPointerdown = (event: PointerEvent): void => {
    if (!isExceptions()) return;
    const candidate = resolve();
    if (candidate && event.target === candidate) arm(candidate);
    else if (scanner && event.target !== scanner && !getScanButton(event.target)) release();
  };

  const onClick = (event: MouseEvent): void => {
    if (!isExceptions() || !scanner?.value.trim()) return;
    const button = getScanButton(event.target);
    if (!button) return;
    submittedBy = button;
    schedule();
  };

  const attach = (signal: AbortSignal): void => {
    const capture = { signal, capture: true, passive: true };
    page.addEventListener('keydown', onKeydown, capture);
    page.addEventListener(
      'focusout',
      (event) => {
        if (event.target === scanner) schedule();
      },
      capture,
    );
    page.addEventListener('pointerdown', onPointerdown, capture);
    page.addEventListener('click', onClick, capture);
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
  let lastPath = view.location.pathname;
  const routeObserver = new view.MutationObserver(() => {
    const nextPath = view.location.pathname;
    if (nextPath !== lastPath) {
      lastPath = nextPath;
      refresh();
    }
  });
  if (page.body) routeObserver.observe(page.body, { subtree: true, childList: true });

  const dispose = (): void => {
    disposed = true;
    routeObserver.disconnect();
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
