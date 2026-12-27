// src/views/inventory/audit.ts
import {
  isAuditListRoute,
  parseAuditIdFromPathname,
  shouldUseSubmitAudit,
  type AuditFailureCode,
  type AuditRunState,
} from '../../models/inventory/audit';
import type { AuditController } from '../../ports/inventory/audit';

const BANNER_CLASS = 'valmo-audit-banner';
const MODAL_NOTE_CLASS = 'valmo-audit-modal-note';
const DISCARD_COPY_SUBSTRING = 'without scanning any shipments';
const CLOSE_DIALOG_TITLE = 'confirm close audit';
const START_DIALOG_TITLE = 'confirm start audit';
const DISCARD_BUTTON_TEXT = 'Discard Audit';
const SUBMIT_BUTTON_TEXT = 'Submit Audit';
const ORIGINAL_LABEL_ATTR = 'data-valmo-original-label';
const ORIGINAL_COPY_ATTR = 'data-valmo-original-copy';

const ERROR_MESSAGES: Readonly<Record<AuditFailureCode, string>> = {
  'missing-location-id': 'Could not determine hub location ID for auto-audit.',
  unauthorized: 'Console session expired. Sign in again to run auto-audit.',
  'rate-limited': 'Too many requests while auditing. Wait a moment and retry.',
  timeout: 'Auto-audit request timed out. Retry to complete all scans.',
  network: 'Network error while fetching or scanning audit waybills.',
  'invalid-response': 'Unexpected audit or report response from Console.',
  'scan-failed': 'Some waybills failed to scan during auto-audit.',
  'route-disposed': '',
  unexpected: 'Unexpected error while running auto-audit.',
};

export interface InventoryAuditViewOptions {
  readonly controller: AuditController;
  readonly resolveLocationId: () => number | undefined;
  readonly notify?: (reason: AuditFailureCode) => void;
}

export interface InventoryAuditViewHandle {
  readonly refresh: () => void;
  readonly dispose: () => void;
}

/**
 * Mounts automated zero-missed-scan orchestration and close-modal mutation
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
  let bannerElement: HTMLElement | undefined;
  let bannerTextElement: HTMLParagraphElement | undefined;
  let bannerRetryButton: HTMLButtonElement | undefined;
  let isDisposed = false;
  let isScheduled = false;

  const readPathname = (): string => host?.location.pathname ?? '';

  const captureLocationIfAvailable = (): number | undefined => {
    const resolved = options.resolveLocationId();
    if (resolved !== undefined) pendingLocationId = resolved;
    return resolved ?? pendingLocationId;
  };

  const removeBanner = (): void => {
    bannerElement?.remove();
    bannerElement = undefined;
    bannerTextElement = undefined;
    bannerRetryButton = undefined;
  };

  const renderBanner = (state: AuditRunState): void => {
    if (!activeAuditId || state.status === 'idle') {
      removeBanner();
      return;
    }

    const view = describeBanner(state);
    if (!view) {
      removeBanner();
      return;
    }

    if (!bannerElement || !bannerTextElement) {
      bannerElement = document.createElement('div');
      bannerElement.className = `${BANNER_CLASS} ${view.toneClass}`;
      bannerElement.setAttribute('role', 'status');
      bannerElement.setAttribute('aria-live', 'polite');

      bannerTextElement = document.createElement('p');
      bannerTextElement.textContent = view.message;
      bannerElement.append(bannerTextElement);
      document.body.append(bannerElement);
    }

    const nextClass = `${BANNER_CLASS} ${view.toneClass}`;
    if (bannerElement.className !== nextClass) {
      bannerElement.className = nextClass;
    }
    if (bannerTextElement.textContent !== view.message) {
      bannerTextElement.textContent = view.message;
    }

    if (view.showRetry) {
      const nextLabel = state.status === 'ready' ? 'Retry Failed' : 'Retry';
      if (!bannerRetryButton) {
        bannerRetryButton = document.createElement('button');
        bannerRetryButton.type = 'button';
        bannerRetryButton.addEventListener('click', () => {
          void options.controller.retryFailed();
        });
        bannerElement.append(bannerRetryButton);
      }
      if (bannerRetryButton.textContent !== nextLabel) {
        bannerRetryButton.textContent = nextLabel;
      }
    } else if (bannerRetryButton) {
      bannerRetryButton.remove();
      bannerRetryButton = undefined;
    }
  };

  const syncCloseDialog = (): void => {
    if (!activeAuditId) return;
    const dialogs = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')];
    for (const dialog of dialogs) {
      if (!isCloseAuditDialog(dialog)) continue;
      mutateCloseAuditDialog(document, dialog, currentState);
    }
  };

  const sync = (): void => {
    if (isDisposed || !host) return;
    const pathname = readPathname();

    if (isAuditListRoute(pathname)) {
      captureLocationIfAvailable();
      if (activeAuditId !== undefined) {
        activeAuditId = undefined;
        startedAuditId = undefined;
        options.controller.cancel();
        removeBanner();
      }
      return;
    }

    const auditId = parseAuditIdFromPathname(pathname);
    if (!auditId) {
      if (activeAuditId !== undefined) {
        activeAuditId = undefined;
        startedAuditId = undefined;
        options.controller.cancel();
        removeBanner();
      }
      return;
    }

    activeAuditId = auditId;
    const locationId = captureLocationIfAvailable();

    if (startedAuditId !== auditId) {
      if (locationId === undefined) {
        currentState = { status: 'error', auditId, reason: 'missing-location-id' };
        options.notify?.('missing-location-id');
        renderBanner(currentState);
        syncCloseDialog();
        return;
      }
      startedAuditId = auditId;
      void options.controller.startForAudit(auditId, locationId);
    }

    renderBanner(currentState);
    syncCloseDialog();
  };

  const handleClick = (event: MouseEvent): void => {
    if (isDisposed) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest('button');
    if (!button) return;
    const dialog = button.closest('[role="dialog"]');
    if (!dialog) return;
    const dialogText = normalizedText(dialog).toLowerCase();
    if (dialogText.includes(START_DIALOG_TITLE)) {
      captureLocationIfAvailable();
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

  const unsubscribe = options.controller.subscribe((next) => {
    currentState = next;
    if (next.status === 'error') {
      options.notify?.(next.reason);
    }
    if (!isDisposed) {
      renderBanner(currentState);
      syncCloseDialog();
    }
  });

  const isOwnNode = (node: Node): boolean => {
    if (bannerElement && (node === bannerElement || bannerElement.contains(node))) return true;
    return (
      node instanceof Element &&
      (node.classList.contains(BANNER_CLASS) ||
        node.classList.contains(MODAL_NOTE_CLASS) ||
        node.closest(`.${BANNER_CLASS}, .${MODAL_NOTE_CLASS}`) !== null)
    );
  };

  const handleMutations: MutationCallback = (records) => {
    if (isDisposed) return;
    const hasExternalChange = records.some((record) => {
      if (!isOwnNode(record.target)) {
        const addedExternal = [...record.addedNodes].some((node) => !isOwnNode(node));
        const removedExternal = [...record.removedNodes].some((node) => !isOwnNode(node));
        return addedExternal || removedExternal;
      }
      return false;
    });
    if (hasExternalChange) refresh();
  };

  const observer = new MutationObserver(handleMutations);
  observer.observe(document.body, {
    subtree: true,
    childList: true,
  });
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
      removeBanner();
    },
  };
}

interface BannerDescriptor {
  readonly message: string;
  readonly toneClass: string;
  readonly showRetry: boolean;
}

function describeBanner(state: AuditRunState): BannerDescriptor | undefined {
  switch (state.status) {
    case 'idle':
      return undefined;
    case 'fetching-waybills':
      return {
        message: 'Fetching inventory and RTO waybills for auto-audit…',
        toneClass: 'is-busy',
        showRetry: false,
      };
    case 'scanning':
      return {
        message:
          state.failed > 0
            ? `Auto-scanning ${state.scanned}/${state.total} waybills (${state.failed} failed)…`
            : `Auto-scanning ${state.scanned}/${state.total} waybills…`,
        toneClass: 'is-busy',
        showRetry: false,
      };
    case 'ready':
      if (state.failedWaybills.length > 0) {
        return {
          message: `${state.scanned}/${state.total} waybills scanned (${state.failedWaybills.length} failed).`,
          toneClass: 'is-warning',
          showRetry: true,
        };
      }
      return {
        message: `All ${state.total} waybills scanned (0 missing). Ready to submit.`,
        toneClass: 'is-ready',
        showRetry: false,
      };
    case 'empty':
      return {
        message: 'No inventory or RTO waybills found. Safe to discard audit.',
        toneClass: 'is-empty',
        showRetry: false,
      };
    case 'error': {
      const msg = ERROR_MESSAGES[state.reason];
      return {
        message: msg || 'Auto-audit encountered an error.',
        toneClass: 'is-error',
        showRetry: state.reason !== 'missing-location-id',
      };
    }
  }
}

function isCloseAuditDialog(dialog: HTMLElement): boolean {
  return normalizedText(dialog).toLowerCase().includes(CLOSE_DIALOG_TITLE);
}

function mutateCloseAuditDialog(
  document: Document,
  dialog: HTMLElement,
  state: AuditRunState,
): void {
  const buttons = [...dialog.querySelectorAll<HTMLButtonElement>('button')];
  const primaryButton = findPrimaryCloseButton(buttons);
  if (!primaryButton) return;

  const originalLabel =
    primaryButton.getAttribute(ORIGINAL_LABEL_ATTR) ?? normalizedText(primaryButton);
  if (!primaryButton.hasAttribute(ORIGINAL_LABEL_ATTR)) {
    primaryButton.setAttribute(ORIGINAL_LABEL_ATTR, originalLabel);
  }

  const hasManualScans = originalLabel.toLowerCase() === SUBMIT_BUTTON_TEXT.toLowerCase();
  const useSubmit = shouldUseSubmitAudit(state, hasManualScans);

  const discardParagraph = findDiscardCopyParagraph(dialog);
  if (discardParagraph && !discardParagraph.hasAttribute(ORIGINAL_COPY_ATTR)) {
    discardParagraph.setAttribute(ORIGINAL_COPY_ATTR, discardParagraph.textContent ?? '');
  }

  if (!useSubmit) {
    if (primaryButton.textContent !== originalLabel) {
      primaryButton.textContent = originalLabel;
    }
    if (primaryButton.disabled) primaryButton.disabled = false;
    if (primaryButton.hasAttribute('aria-busy')) primaryButton.removeAttribute('aria-busy');
    if (discardParagraph) {
      const originalCopy = discardParagraph.getAttribute(ORIGINAL_COPY_ATTR) ?? '';
      if (discardParagraph.textContent !== originalCopy) {
        discardParagraph.textContent = originalCopy;
      }
    }
    dialog.querySelector(`.${MODAL_NOTE_CLASS}`)?.remove();
    return;
  }

  if (primaryButton.textContent !== SUBMIT_BUTTON_TEXT) {
    primaryButton.textContent = SUBMIT_BUTTON_TEXT;
  }
  if (discardParagraph) {
    const submitCopy = 'Are you sure you want to submit this audit?';
    if (discardParagraph.textContent !== submitCopy) {
      discardParagraph.textContent = submitCopy;
    }
  }

  const isInFlight = state.status === 'fetching-waybills' || state.status === 'scanning';
  const hasError = state.status === 'error';
  const shouldDisable = isInFlight || hasError;
  if (primaryButton.disabled !== shouldDisable) {
    primaryButton.disabled = shouldDisable;
  }
  if (isInFlight) {
    if (primaryButton.getAttribute('aria-busy') !== 'true') {
      primaryButton.setAttribute('aria-busy', 'true');
    }
  } else if (primaryButton.hasAttribute('aria-busy')) {
    primaryButton.removeAttribute('aria-busy');
  }

  updateModalNote(document, dialog, discardParagraph, state);
}

function updateModalNote(
  document: Document,
  dialog: HTMLElement,
  anchor: HTMLElement | undefined,
  state: AuditRunState,
): void {
  const descriptor = describeBanner(state);
  let note = dialog.querySelector<HTMLParagraphElement>(`.${MODAL_NOTE_CLASS}`);
  if (!descriptor) {
    note?.remove();
    return;
  }

  if (!note) {
    note = document.createElement('p');
    note.className = MODAL_NOTE_CLASS;
    if (anchor) {
      anchor.after(note);
    } else {
      dialog.append(note);
    }
  }

  const isWarning =
    state.status === 'error' || (state.status === 'ready' && state.failedWaybills.length > 0);
  const nextClass = isWarning ? `${MODAL_NOTE_CLASS} is-warning` : MODAL_NOTE_CLASS;
  if (note.className !== nextClass) note.className = nextClass;
  if (note.textContent !== descriptor.message) note.textContent = descriptor.message;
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
  const candidates = [...dialog.querySelectorAll<HTMLElement>('p, div')];
  return candidates.find((el) => {
    if (el.children.length > 0) return false;
    const raw = (el.getAttribute(ORIGINAL_COPY_ATTR) ?? el.textContent ?? '').toLowerCase();
    return raw.includes(DISCARD_COPY_SUBSTRING);
  });
}

function normalizedText(element: Element): string {
  return (element.textContent ?? '').trim().replace(/\s+/g, ' ');
}
