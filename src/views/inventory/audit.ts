// src/views/inventory/audit.ts
import {
  isAuditListRoute,
  parseAuditIdFromPathname,
  shouldUseSubmitAudit,
  type AuditFailureCode,
  type AuditRunState,
} from '../../models/inventory/audit';
import type { AuditController, AuditScheduler } from '../../ports/inventory/audit';

const TOAST_MS = 6_000;
const DISCARD_COPY_SUBSTRING = 'without scanning any shipments';
const CLOSE_DIALOG_TITLE = 'confirm close audit';
const START_DIALOG_TITLE = 'confirm start audit';
const DISCARD_BUTTON_TEXT = 'Discard Audit';
const SUBMIT_BUTTON_TEXT = 'Submit Audit';
const SUBMIT_COPY_TEXT = 'Are you sure you want to submit this audit?';
const ORIGINAL_LABEL_ATTR = 'data-valmo-original-label';
const ORIGINAL_COPY_ATTR = 'data-valmo-original-copy';

const ERROR_TEXT: Readonly<Record<AuditFailureCode, string>> = {
  'missing-location-id': 'Could not determine hub location ID for auto-audit.',
  unauthorized: 'Your Console session could not be verified. Sign in again.',
  'rate-limited': 'Too many requests. Wait a moment and try again.',
  timeout: 'Auto-audit took too long. Try again.',
  network: 'A network error occurred while running auto-audit. Try again.',
  'invalid-response': 'Could not verify the audit or report response from Console.',
  'scan-failed': 'Some waybills failed to scan during auto-audit.',
  'route-disposed': '',
  unexpected: 'Could not complete auto-audit. Try again.',
};

export interface InventoryAuditViewOptions {
  readonly controller: AuditController;
  readonly resolveLocationId: () => number | undefined;
  readonly notify: (reason: AuditFailureCode) => void;
  readonly clearError: () => void;
}

export interface InventoryAuditViewHandle {
  readonly refresh: () => void;
  readonly dispose: () => void;
}

/**
 * Mounts background zero-missed-scan orchestration and close-modal mutation
 * for Valmo Console Inventory Audit routes.
 */
export function createInventoryAuditView(
  document: Document,
  options: InventoryAuditViewOptions,
): InventoryAuditViewHandle {
  const host = document.defaultView;
  let activeAuditId: string | undefined;
  let startedAuditId: string | undefined;
  let pendingLocationId: number | undefined;
  let currentState: AuditRunState = options.controller.getState();
  let isDisposed = false;
  let isScheduled = false;

  const captureLocation = (): number | undefined => {
    const resolved = options.resolveLocationId();
    if (resolved !== undefined) pendingLocationId = resolved;
    return resolved ?? pendingLocationId;
  };

  const resetActiveAudit = (): void => {
    if (activeAuditId === undefined) return;
    activeAuditId = undefined;
    startedAuditId = undefined;
    options.controller.cancel();
    options.clearError();
  };

  const syncCloseDialog = (): void => {
    if (!activeAuditId) return;
    for (const dialog of document.querySelectorAll<HTMLElement>('[role="dialog"]')) {
      if (isCloseAuditDialog(dialog)) mutateCloseAuditDialog(dialog, currentState);
    }
  };

  const tryStartAudit = (auditId: string, locationId: number | undefined): void => {
    if (locationId === undefined) {
      currentState = { status: 'error', auditId, reason: 'missing-location-id' };
      options.notify('missing-location-id');
      syncCloseDialog();
      return;
    }
    startedAuditId = auditId;
    options.clearError();
    void options.controller.startForAudit(auditId, locationId);
  };

  const sync = (): void => {
    if (isDisposed || !host) return;
    const pathname = host.location.pathname;
    if (isAuditListRoute(pathname)) {
      captureLocation();
      resetActiveAudit();
      return;
    }
    const auditId = parseAuditIdFromPathname(pathname);
    if (!auditId) return resetActiveAudit();

    activeAuditId = auditId;
    const locationId = captureLocation();
    if (startedAuditId !== auditId) {
      tryStartAudit(auditId, locationId);
    }
    syncCloseDialog();
  };

  const handleClick = (event: MouseEvent): void => {
    if (isDisposed || !(event.target instanceof Element)) return;
    const dialog = event.target.closest('button')?.closest('[role="dialog"]');
    if (dialog && normalizedText(dialog).toLowerCase().includes(START_DIALOG_TITLE)) {
      captureLocation();
    }
  };

  const refresh = (): void => {
    if (isScheduled || isDisposed) return;
    isScheduled = true;
    queueMicrotask(() => {
      isScheduled = false;
      if (!isDisposed) sync();
    });
  };

  const observer = new MutationObserver(refresh);

  const unsubscribe = options.controller.subscribe((next) => {
    currentState = next;
    if (next.status === 'error') {
      options.notify(next.reason);
    } else if (next.status === 'ready' && next.failedWaybills.length > 0) {
      options.notify('scan-failed');
    }
    if (!isDisposed) syncCloseDialog();
  });

  observer.observe(document.body, { subtree: true, childList: true });
  document.addEventListener('click', handleClick, true);
  sync();

  return {
    refresh,
    dispose: () => {
      isDisposed = true;
      unsubscribe();
      observer.disconnect();
      document.removeEventListener('click', handleClick, true);
      options.controller.cancel();
      options.clearError();
    },
  };
}

/** Displays accessible error feedback matching the extension toast style. */
export function createInventoryAuditToast(
  document: Document,
  scheduler: AuditScheduler,
): {
  readonly notify: (reason: AuditFailureCode) => void;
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

  const notify = (reason: AuditFailureCode): void => {
    const text = ERROR_TEXT[reason];
    if (!text) return;
    if (!toast || !message) {
      toast = document.createElement('div');
      toast.className = 'valmo-inventory-audit-toast';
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

function isCloseAuditDialog(dialog: HTMLElement): boolean {
  return normalizedText(dialog).toLowerCase().includes(CLOSE_DIALOG_TITLE);
}

function mutateCloseAuditDialog(dialog: HTMLElement, state: AuditRunState): void {
  const buttons = [...dialog.querySelectorAll<HTMLButtonElement>('button')];
  const primaryButton = findPrimaryCloseButton(buttons);
  if (!primaryButton) return;

  const originalLabel = rememberOriginalAttr(
    primaryButton,
    ORIGINAL_LABEL_ATTR,
    normalizedText(primaryButton),
  );
  const discardParagraph = findDiscardCopyParagraph(dialog);
  const originalCopy = discardParagraph
    ? rememberOriginalAttr(discardParagraph, ORIGINAL_COPY_ATTR, discardParagraph.textContent ?? '')
    : '';

  const hasManualScans = originalLabel.toLowerCase() === SUBMIT_BUTTON_TEXT.toLowerCase();
  if (!shouldUseSubmitAudit(state, hasManualScans)) {
    restoreDiscardState(primaryButton, originalLabel, discardParagraph, originalCopy);
    return;
  }
  applySubmitState(primaryButton, discardParagraph, state);
}

function restoreDiscardState(
  button: HTMLButtonElement,
  originalLabel: string,
  paragraph: HTMLElement | undefined,
  originalCopy: string,
): void {
  setTextIfChanged(button, originalLabel);
  if (button.disabled) button.disabled = false;
  if (button.hasAttribute('aria-busy')) button.removeAttribute('aria-busy');
  if (paragraph) setTextIfChanged(paragraph, originalCopy);
}

function applySubmitState(
  button: HTMLButtonElement,
  paragraph: HTMLElement | undefined,
  state: AuditRunState,
): void {
  setTextIfChanged(button, SUBMIT_BUTTON_TEXT);
  if (paragraph) setTextIfChanged(paragraph, SUBMIT_COPY_TEXT);

  const isInFlight = state.status === 'fetching-waybills' || state.status === 'scanning';
  const shouldDisable = isInFlight || state.status === 'error';
  if (button.disabled !== shouldDisable) button.disabled = shouldDisable;
  if (isInFlight) {
    setAttrIfChanged(button, 'aria-busy', 'true');
  } else if (button.hasAttribute('aria-busy')) {
    button.removeAttribute('aria-busy');
  }
}

function findPrimaryCloseButton(
  buttons: readonly HTMLButtonElement[],
): HTMLButtonElement | undefined {
  return buttons.find((btn) => {
    const label = (btn.getAttribute(ORIGINAL_LABEL_ATTR) ?? normalizedText(btn)).toLowerCase();
    return (
      label === DISCARD_BUTTON_TEXT.toLowerCase() || label === SUBMIT_BUTTON_TEXT.toLowerCase()
    );
  });
}

function findDiscardCopyParagraph(dialog: HTMLElement): HTMLElement | undefined {
  const candidates = [...dialog.querySelectorAll<HTMLElement>('p, span, div')];
  return candidates.find((el) => {
    const raw = (el.getAttribute(ORIGINAL_COPY_ATTR) ?? el.textContent ?? '').toLowerCase();
    if (!raw.includes(DISCARD_COPY_SUBSTRING)) return false;
    return ![...el.children].some((child) =>
      (child.textContent ?? '').toLowerCase().includes(DISCARD_COPY_SUBSTRING),
    );
  });
}

function rememberOriginalAttr(element: HTMLElement, attr: string, fallback: string): string {
  const existing = element.getAttribute(attr);
  if (existing !== null) return existing;
  element.setAttribute(attr, fallback);
  return fallback;
}

function setAttrIfChanged(element: Element, name: string, value: string): void {
  if (element.getAttribute(name) !== value) element.setAttribute(name, value);
}

function setTextIfChanged(element: Element, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

function normalizedText(element: Element): string {
  return (element.textContent ?? '').trim().replace(/\s+/g, ' ');
}
