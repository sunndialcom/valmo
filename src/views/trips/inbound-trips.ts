// src/views/trips/inbound-trips.ts
import {
  TripCodeSchema,
  type InboundTripDispatchFailureCode,
  type InboundTripRowTarget,
} from '../../models/trips/inbound-trips';
import type {
  InboundTripsDispatchExecute,
  InboundTripsDispatchNotify,
  InboundTripsDispatchOpenTab,
  InboundTripsDispatchScheduler,
} from '../../ports/trips/inbound-trips';

const ROUTE = '/captain/trips/inbound';
const BUTTON_CLASS = 'valmo-inbound-dispatch-button';
const BUTTON_ATTR = 'data-valmo-dispatch-for';
const BUTTON_LABEL = 'Dispatch All Connections and Print Trip Sheet';
const TOAST_MS = 6_000;
const SVG_NS = 'http://www.w3.org/2000/svg';

const ERROR_TEXT: Readonly<Record<InboundTripDispatchFailureCode, string>> = {
  'missing-row-data': 'Could not read Trip No. from this row.',
  'no-pending-connections': 'No pending connection sheets found for this trip.',
  unauthorized: 'Your Console session could not be verified. Sign in again.',
  'rate-limited': 'Too many requests. Wait a moment and try again.',
  timeout: 'Dispatching the inbound trip took too long. Try again.',
  network: 'A network error occurred while dispatching the trip. Try again.',
  'invalid-response': 'Could not verify the trip or connection response from Console.',
  'upload-failed': 'Could not upload the dispatch image. Try again.',
  'popup-blocked': 'Pop-up was blocked. Allow pop-ups for Console to open the print sheet.',
  unexpected: 'Could not dispatch the inbound trip. Try again.',
  'route-disposed': '',
};

interface InboundTripsDispatchViewOptions {
  readonly execute: InboundTripsDispatchExecute;
  readonly openTab: InboundTripsDispatchOpenTab;
  readonly notify: InboundTripsDispatchNotify;
  readonly clearError: () => void;
}

interface ColumnMap {
  readonly tripNo: number;
  readonly tripStatus: number;
  readonly action: number;
}

interface ActiveJob {
  readonly tripCode: string;
  readonly controller: AbortController;
}

/** Mounts the one-click dispatch icon button on Completed inbound trip rows. */
export function inboundTripsDispatchView(
  document: Document,
  options: InboundTripsDispatchViewOptions,
): {
  readonly refresh: () => void;
  readonly dispose: () => void;
} {
  const host = document.defaultView;
  let activeJob: ActiveJob | undefined;
  let isDisposed = false;
  let isScheduled = false;

  const isOnRoute = (): boolean => {
    if (isDisposed || !host) return false;
    const normalized = host.location.pathname.replace(/\/+$/, '') || '/';
    return normalized === ROUTE;
  };

  const sync = (): void => {
    if (!isOnRoute()) {
      activeJob?.controller.abort();
      activeJob = undefined;
      removeAllButtons(document);
      options.clearError();
      return;
    }

    const tables = [...document.querySelectorAll('table')];
    for (const table of tables) {
      syncTable(table);
    }
  };

  const syncTable = (table: HTMLTableElement): void => {
    const columns = resolveColumns(table);
    if (!columns) return;
    const rows = [...table.querySelectorAll<HTMLTableRowElement>('tbody tr')];
    for (const row of rows) {
      syncRow(row, columns);
    }
  };

  const syncRow = (row: HTMLTableRowElement, columns: ColumnMap): void => {
    const cells = [...row.querySelectorAll('td')];
    const statusCell = cells[columns.tripStatus];
    const actionCell = cells[columns.action];
    const target = extractTarget(cells, columns);
    const isCompleted = statusCell
      ? normalizedText(statusCell).toUpperCase() === 'COMPLETED'
      : false;
    const existing = actionCell?.querySelector<HTMLButtonElement>(`button.${BUTTON_CLASS}`);

    if (!actionCell || !isCompleted || !target) {
      existing?.remove();
      return;
    }

    const container = resolveActionContainer(actionCell);
    const button = ensureRowButton(
      document,
      container,
      existing,
      target,
      () => void runRow(target),
    );
    const isBusy = activeJob?.tripCode === target.tripCode;
    setButtonBusy(button, isBusy || activeJob !== undefined);
  };

  async function runRow(target: InboundTripRowTarget): Promise<void> {
    if (activeJob || !isOnRoute()) return;
    options.clearError();
    const job: ActiveJob = {
      tripCode: target.tripCode,
      controller: new AbortController(),
    };
    activeJob = job;
    sync();

    try {
      const result = await options.execute(target, job.controller.signal);
      if (!isOnRoute() || job.controller.signal.aborted) return;
      if (!result.success) {
        options.notify(result.reason);
        return;
      }
      if (!options.openTab(result.value.printUrl)) {
        options.notify('popup-blocked');
      }
    } catch {
      if (isOnRoute()) options.notify('unexpected');
    } finally {
      if (activeJob === job) activeJob = undefined;
      sync();
    }
  }

  const refresh = (): void => {
    if (isScheduled || isDisposed) return;
    isScheduled = true;
    queueMicrotask(() => {
      isScheduled = false;
      if (!isDisposed) sync();
    });
  };

  const observer = new MutationObserver(refresh);
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
  });
  sync();

  return {
    refresh,
    dispose: () => {
      isDisposed = true;
      activeJob?.controller.abort();
      activeJob = undefined;
      observer.disconnect();
      removeAllButtons(document);
      options.clearError();
    },
  };
}

function resolveColumns(table: HTMLTableElement): ColumnMap | undefined {
  const headers = [...table.querySelectorAll('thead th')].map((th) =>
    normalizedText(th).toLowerCase(),
  );
  if (headers.length === 0) return undefined;
  const tripNo = headers.indexOf('trip no.');
  const tripStatus = headers.indexOf('trip status');
  const action = headers.indexOf('action');
  if (tripNo === -1 || tripStatus === -1 || action === -1) {
    return undefined;
  }
  return { tripNo, tripStatus, action };
}

function extractTarget(
  cells: readonly HTMLTableCellElement[],
  columns: ColumnMap,
): InboundTripRowTarget | undefined {
  const tripCell = cells[columns.tripNo];
  if (!tripCell) return undefined;
  const parsed = TripCodeSchema.safeParse(normalizedText(tripCell));
  return parsed.success ? { tripCode: parsed.data } : undefined;
}

function resolveActionContainer(actionCell: HTMLTableCellElement): HTMLElement {
  const firstButton = actionCell.querySelector('button');
  return firstButton?.parentElement ?? actionCell;
}

function ensureRowButton(
  document: Document,
  container: HTMLElement,
  existing: HTMLButtonElement | null | undefined,
  target: InboundTripRowTarget,
  onClick: () => void,
): HTMLButtonElement {
  if (existing && existing.getAttribute(BUTTON_ATTR) === target.tripCode) {
    return existing;
  }
  existing?.remove();

  const nativeButtons = [...container.querySelectorAll<HTMLButtonElement>('button')].filter(
    (btn) => !btn.classList.contains(BUTTON_CLASS),
  );
  const outlineSample = nativeButtons[0];
  const lastNative = nativeButtons[nativeButtons.length - 1];

  const button = document.createElement('button');
  button.type = 'button';
  button.className = [outlineSample?.className ?? '', BUTTON_CLASS].filter(Boolean).join(' ');
  button.setAttribute(BUTTON_ATTR, target.tripCode);
  button.setAttribute('aria-label', BUTTON_LABEL);
  button.title = BUTTON_LABEL;
  button.append(createDispatchIcon(document));
  button.addEventListener('click', onClick);

  if (lastNative) {
    lastNative.after(button);
  } else {
    container.append(button);
  }
  return button;
}

function createDispatchIcon(document: Document): SVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M5 12h14M13 5l7 7-7 7');
  svg.append(path);
  return svg;
}

function setButtonBusy(button: HTMLButtonElement, busy: boolean): void {
  button.disabled = busy;
  button.setAttribute('aria-busy', String(busy));
  button.classList.toggle('is-busy', busy);
}

function removeAllButtons(document: Document): void {
  for (const button of document.querySelectorAll(`button.${BUTTON_CLASS}`)) {
    button.remove();
  }
}

function normalizedText(element: Element): string {
  return (element.textContent ?? '').trim().replace(/\s+/g, ' ');
}

/** Displays accessible error feedback for failed inbound trip dispatch attempts. */
export function createInboundTripsDispatchToast(
  document: Document,
  scheduler: InboundTripsDispatchScheduler,
): {
  readonly notify: InboundTripsDispatchNotify;
  readonly clear: () => void;
} {
  let toast: HTMLElement | undefined;
  let message: HTMLParagraphElement | undefined;
  let cancelTimer = (): void => undefined;

  const clear = (): void => {
    cancelTimer();
    cancelTimer = () => undefined;
    toast?.remove();
    toast = undefined;
    message = undefined;
  };

  const armTimer = (): void => {
    cancelTimer();
    cancelTimer = scheduler.schedule(clear, TOAST_MS);
  };

  const notify: InboundTripsDispatchNotify = (reason) => {
    const text = ERROR_TEXT[reason];
    if (!text) return;
    if (!toast || !message) {
      toast = document.createElement('div');
      toast.className = 'valmo-inbound-dispatch-toast';
      toast.setAttribute('role', 'alert');
      toast.setAttribute('aria-live', 'assertive');

      message = document.createElement('p');
      const close = document.createElement('button');
      close.type = 'button';
      close.setAttribute('aria-label', 'Dismiss error');
      close.textContent = '×';
      close.addEventListener('click', clear);

      toast.addEventListener('focusin', () => cancelTimer());
      toast.addEventListener('focusout', () => {
        if (!toast?.contains(document.activeElement)) armTimer();
      });
      toast.append(message, close);
      document.body.append(toast);
    }
    message.textContent = text;
    armTimer();
  };

  return { notify, clear };
}
