// src/views/tracking/waybill.ts
import { WaybillBridgeOpenMessageSchema } from '../../models/tracking/waybill';

const TARGET_ROUTES = new Set(['/captain/inventory/awb', '/captain/rto/waybill']);
const METABASE_ORIGIN = 'https://valmo-metabase.meeshogcp.in';
const SEARCH_INPUT_SELECTOR = 'input[placeholder="Search Waybill"]';
const MODAL_SELECTOR = 'dialog[open], [role="dialog"][aria-modal="true"]';
const DIALOG_TITLE_PREFIX = 'Waybill Number - ';

interface PendingModalReturn {
  readonly requestId: string;
  readonly sourceWindow: Window;
  readonly waybillNo: string;
  sawOpen: boolean;
}

/**
 * Bridges Metabase waybill clicks to Console's native top-bar "Search Waybill"
 * modal so tracking history opens natively over the current page, and restores
 * focus to the clicked Metabase cell when that native modal closes.
 */
export function createWaybillHistoryOverlay(document: Document): {
  readonly refresh: () => void;
  readonly dispose: () => void;
} {
  const view = document.defaultView;
  if (!view) return { refresh: () => undefined, dispose: () => undefined };

  let isDisposed = false;
  let isScheduled = false;
  let pendingReturn: PendingModalReturn | undefined;

  const isOnTargetRoute = (): boolean => {
    if (isDisposed) return false;
    const normalized = view.location.pathname.replace(/\/+$/, '') || '/';
    return TARGET_ROUTES.has(normalized);
  };

  const notifyClosed = (entry: PendingModalReturn): void => {
    entry.sourceWindow.postMessage(
      { type: 'valmo:waybill-tracking-closed', requestId: entry.requestId },
      METABASE_ORIGIN,
    );
  };

  const checkModalLifecycle = (): void => {
    if (!pendingReturn || isDisposed) return;
    if (!isOnTargetRoute()) {
      pendingReturn = undefined;
      return;
    }
    const isOpen = hasOpenTrackingDialog(document, view, pendingReturn.waybillNo);
    if (isOpen) {
      pendingReturn.sawOpen = true;
      return;
    }
    if (pendingReturn.sawOpen) {
      const completed = pendingReturn;
      pendingReturn = undefined;
      notifyClosed(completed);
    }
  };

  const scheduleCheck = (): void => {
    if (isScheduled || isDisposed) return;
    isScheduled = true;
    queueMicrotask(() => {
      isScheduled = false;
      checkModalLifecycle();
    });
  };

  const triggerNativeSearch = (
    requestId: string,
    sourceWindow: Window,
    waybillNo: string,
  ): void => {
    const controls = findNativeSearchControls(document, view);
    if (!controls) return;

    const previousValue = controls.input.value;
    setNativeInputValue(controls.input, waybillNo, view);
    pendingReturn = {
      requestId,
      sourceWindow,
      waybillNo,
      sawOpen: hasOpenTrackingDialog(document, view, waybillNo),
    };
    // Defer click and restoration across frames so React commits the controlled input state.
    queueMicrotask(() => {
      if (isDisposed) return;
      controls.searchButton.click();
      view.setTimeout(() => {
        if (!isDisposed) setNativeInputValue(controls.input, previousValue, view);
      }, 0);
      scheduleCheck();
    });
  };

  const onMessage = (event: MessageEvent): void => {
    if (!isOnTargetRoute() || event.origin !== METABASE_ORIGIN) return;
    const source = resolveMetabaseIframeSource(document, event.source);
    if (!source) return;
    const parsed = WaybillBridgeOpenMessageSchema.safeParse(event.data);
    if (!parsed.success) return;
    triggerNativeSearch(parsed.data.requestId, source, parsed.data.waybillNo);
  };

  const observer = new view.MutationObserver(scheduleCheck);
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['open', 'aria-modal', 'aria-hidden', 'hidden', 'style', 'class'],
  });
  view.addEventListener('message', onMessage);

  return {
    refresh: () => {
      if (!isOnTargetRoute()) pendingReturn = undefined;
    },
    dispose: () => {
      isDisposed = true;
      pendingReturn = undefined;
      observer.disconnect();
      view.removeEventListener('message', onMessage);
    },
  };
}

function resolveMetabaseIframeSource(
  document: Document,
  source: MessageEventSource | null,
): Window | undefined {
  if (!source) return undefined;
  for (const frame of document.querySelectorAll('iframe')) {
    if (frame.contentWindow === source && frame.src.startsWith(METABASE_ORIGIN)) {
      return frame.contentWindow;
    }
  }
  return undefined;
}

function findNativeSearchControls(
  document: Document,
  view: Window & typeof globalThis,
): { readonly input: HTMLInputElement; readonly searchButton: HTMLButtonElement } | undefined {
  const input = document.querySelector<HTMLInputElement>(SEARCH_INPUT_SELECTOR);
  if (!(input instanceof view.HTMLInputElement)) return undefined;
  for (
    let ancestor: HTMLElement | null = input.parentElement;
    ancestor && ancestor !== document.body;
    ancestor = ancestor.parentElement
  ) {
    for (const button of ancestor.querySelectorAll('button')) {
      if (button.textContent?.trim() === 'Search' && button instanceof view.HTMLButtonElement) {
        return { input, searchButton: button };
      }
    }
  }
  return undefined;
}

function setNativeInputValue(
  input: HTMLInputElement,
  value: string,
  view: Window & typeof globalThis,
): void {
  const descriptor = Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype, 'value');
  descriptor?.set?.call(input, value);
  input.dispatchEvent(new view.Event('input', { bubbles: true }));
}

function hasOpenTrackingDialog(
  document: Document,
  view: Window & typeof globalThis,
  waybillNo: string,
): boolean {
  const expectedTitle = `${DIALOG_TITLE_PREFIX}${waybillNo}`;
  for (const modal of document.querySelectorAll(MODAL_SELECTOR)) {
    if (!(modal instanceof view.HTMLElement) || !isVisible(modal, view)) continue;
    if (modal.textContent?.includes(expectedTitle)) return true;
  }
  return false;
}

function isVisible(element: HTMLElement, view: Window & typeof globalThis): boolean {
  if (element.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
  const style = view.getComputedStyle(element);
  return style.display !== 'none' && style.visibility !== 'hidden';
}
