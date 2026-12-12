// src/views/pod/drs-closure.ts
import {
  parseRvpShipmentPrintLabelRiderId,
  rvpShipmentPrintLabelFailure as fail,
  type RvpShipmentPrintLabelFailureCode,
  type RvpShipmentPrintLabelPrepared,
  type RvpShipmentPrintLabelResult,
  type RvpShipmentPrintLabelSelection,
} from '../../models/pod/drs-closure';
import type {
  RvpShipmentPrintLabelNotify,
  RvpShipmentPrintLabelPrepare,
  RvpShipmentPrintLabelPrint,
  RvpShipmentPrintLabelScheduler,
} from '../../ports/pod/drs-closure';

const ROUTE = '/captain/pod/drs-closure';
const ACTION_TEXT = 'Print Label';
const VALIDATE_TEXT = 'Validate FE';
const DELIVERY_EXECUTIVE_INPUT = 'input[placeholder="Select Delivery Executive"]';
const PICKER_SELECTOR = `${DELIVERY_EXECUTIVE_INPUT},select,[role="combobox"],.ant-select`;
const PLACEHOLDER = /^(?:select|choose|search)\b/i;
const FRAME_READY_MS = 8_000;
const FRAME_CLEANUP_MS = 120_000;
const TOAST_MS = 6_000;
const FRAME_WIDTH_PX = 268;
const FRAME_HEIGHT_PX = 364;
const LAYOUT_TOLERANCE_PX = 1;
const SCROLL_ROUNDING_TOLERANCE_PX = 2;
const ERROR_TEXT: Readonly<Record<RvpShipmentPrintLabelFailureCode, string>> = {
  'missing-selection': 'Select a delivery executive first.',
  'ambiguous-selection': 'Multiple delivery executives share this name. No labels were printed.',
  'stale-selection': 'The delivery executive changed. Click Print Label again.',
  unauthorized: 'Your Console session could not be verified. Sign in again.',
  'rate-limited': 'Too many requests. Wait a moment and try again.',
  timeout: 'Preparing the labels took too long. Try again.',
  network: 'Could not load shipments or label details. Try again.',
  'invalid-response': 'The shipment or label data could not be verified.',
  'empty-batch': 'No RVP shipments found for this delivery executive.',
  'batch-too-large': 'This batch exceeds the supported label limit.',
  'identity-conflict': 'Shipment and label identifiers do not match.',
  'metadata-unavailable': 'Required label details are missing or invalid.',
  'render-failed': 'Could not prepare a printable label for every shipment.',
  'print-unavailable': 'Could not open Chrome print preview.',
  'print-frame-unavailable': 'Could not load the label document for printing.',
  'print-styles-unavailable': 'The label print styles did not load. No labels were sent to print.',
  'print-layout-overflow':
    'A label does not fit on 3 × 4 inch stock. No labels were sent to print.',
  'print-unconfirmed':
    'Chrome did not report when print preview closed. Check before trying again.',
  unexpected: 'Could not prepare the labels. Try again.',
  'route-disposed': '',
};

interface RvpShipmentPrintLabelViewOptions {
  readonly prepare: RvpShipmentPrintLabelPrepare;
  readonly print: RvpShipmentPrintLabelPrint;
  readonly notify: RvpShipmentPrintLabelNotify;
  readonly clearError: () => void;
}
interface RvpShipmentPrintLabelJob {
  readonly controller: AbortController;
  readonly selectionKey: string;
  readonly toolbar: RvpShipmentPrintLabelToolbar;
}
interface RvpShipmentPrintLabelToolbar {
  readonly validate: HTMLButtonElement;
  readonly picker: HTMLElement;
}

/** Mounts the feature in the Console toolbar and owns the route and job lifecycles. */
export function rvpShipmentPrintLabel(
  document: Document,
  options: RvpShipmentPrintLabelViewOptions,
): {
  readonly refresh: () => void;
  readonly dispose: () => void;
} {
  const host = document.defaultView;
  let button: HTMLButtonElement | undefined;
  let job: RvpShipmentPrintLabelJob | undefined;
  let isDisposed = false;
  let isScheduled = false;
  const isOnRoute = (): boolean => !isDisposed && host?.location.pathname === ROUTE;
  const currentToolbar = (): RvpShipmentPrintLabelToolbar | undefined =>
    isOnRoute() ? findToolbar(document) : undefined;
  const sync = (): void => {
    const toolbar = currentToolbar();
    if (!isOnRoute()) {
      job?.controller.abort();
      options.clearError();
    }
    if (job && !matchesJob(toolbar, job)) job.controller.abort();
    if (!toolbar) {
      button?.remove();
      button = undefined;
      return;
    }
    if (button?.previousElementSibling !== toolbar.validate) {
      button?.remove();
      button = createButton(document, toolbar.validate);
      button.addEventListener('click', () => void click());
    }
    setBusy(button, job !== undefined);
  };
  async function click(): Promise<void> {
    const toolbar = currentToolbar();
    if (job || !toolbar) return;
    const selection = readSelection(toolbar.picker);
    if (!selection) {
      options.notify('missing-selection');
      return;
    }
    options.clearError();
    const active = {
      controller: new AbortController(),
      selectionKey: selectionKey(selection),
      toolbar,
    };
    job = active;
    const original = button;
    const hadFocus = document.activeElement === original;
    sync();
    const isCurrent = (): boolean => {
      const latest = currentToolbar();
      return job === active && !active.controller.signal.aborted && matchesJob(latest, active);
    };
    try {
      const result = await runJob(options, active, selection, isCurrent);
      if (isOnRoute() && !result.success) options.notify(result.reason);
    } catch {
      if (isOnRoute()) options.notify('unexpected');
    } finally {
      job = undefined;
      sync();
      if (hadFocus && original?.isConnected && document.activeElement === document.body)
        original.focus();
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
    attributes: true,
    attributeFilter: ['aria-activedescendant', 'aria-selected', 'aria-hidden', 'hidden', 'value'],
  });
  document.addEventListener('change', refresh);
  document.addEventListener('input', refresh);
  sync();
  return {
    refresh,
    dispose: () => {
      isDisposed = true;
      job?.controller.abort();
      observer.disconnect();
      document.removeEventListener('change', refresh);
      document.removeEventListener('input', refresh);
      button?.remove();
      options.clearError();
    },
  };
}

function matchesJob(
  toolbar: RvpShipmentPrintLabelToolbar | undefined,
  job: RvpShipmentPrintLabelJob,
): boolean {
  return (
    toolbar?.picker === job.toolbar.picker &&
    toolbar.validate === job.toolbar.validate &&
    selectionKey(readSelection(toolbar.picker)) === job.selectionKey
  );
}

async function runJob(
  options: RvpShipmentPrintLabelViewOptions,
  job: RvpShipmentPrintLabelJob,
  selection: RvpShipmentPrintLabelSelection,
  isCurrent: () => boolean,
): Promise<RvpShipmentPrintLabelResult<'handed-off'>> {
  const prepared = await options.prepare(selection, job.controller.signal, isCurrent);
  if (!isCurrent()) return fail('stale-selection');
  if (!prepared.success) return prepared;
  const guard = new AbortController();
  const stop = (): void => guard.abort();
  job.controller.signal.addEventListener('abort', stop, { once: true });
  try {
    const result = await options.print(prepared.value, guard.signal, isCurrent);
    return result.success || isCurrent() ? result : fail('stale-selection');
  } finally {
    job.controller.signal.removeEventListener('abort', stop);
  }
}

function findToolbar(document: Document): RvpShipmentPrintLabelToolbar | undefined {
  const matches = [...document.querySelectorAll('button')].filter(
    (el) => text(el) === VALIDATE_TEXT && visible(el),
  );
  const [validate] = matches;
  if (matches.length !== 1 || !validate) return undefined;
  for (
    let parent = validate.parentElement;
    parent && parent !== document.body;
    parent = parent.parentElement
  ) {
    const explicit = [...parent.querySelectorAll<HTMLElement>(DELIVERY_EXECUTIVE_INPUT)].filter(
      visible,
    );
    const pickers = explicit.length
      ? explicit
      : [...parent.querySelectorAll<HTMLElement>(PICKER_SELECTOR)].filter(
          (el) => visible(el) && (!el.closest('.ant-select') || el.matches('.ant-select')),
        );
    const [picker] = pickers;
    if (pickers.length > 1) return undefined;
    if (picker) return { validate, picker };
  }
  return undefined;
}

function readSelection(picker: HTMLElement): RvpShipmentPrintLabelSelection | undefined {
  if (picker instanceof HTMLSelectElement) {
    const option = picker.selectedOptions.item(0);
    if (!option || option.disabled || !option.value) return undefined;
    return selectionFrom(option.value, text(option));
  }
  const active = picker.querySelector<HTMLElement>(
    '.ant-select-selection-item,[role="option"][aria-selected="true"],[data-slot="select-value"]',
  );
  if (active) return selectionFrom(active.getAttribute('data-rider-id'), text(active));
  if (picker instanceof HTMLInputElement && picker.matches(DELIVERY_EXECUTIVE_INPUT)) {
    const id = readDrsPickerIdentity(picker);
    if (id !== null) return selectionFrom(id, '');
  }
  const inputValue =
    picker instanceof HTMLInputElement &&
    (picker.readOnly || picker.matches(DELIVERY_EXECUTIVE_INPUT))
      ? picker.value.trim().replace(/\s+/g, ' ')
      : '';
  return selectionFrom(null, inputValue || text(picker));
}

function selectionFrom(
  rawId: string | null,
  label: string,
): RvpShipmentPrintLabelSelection | undefined {
  const id = parseRvpShipmentPrintLabelRiderId(
    rawId && /^\d+$/.test(rawId) ? Number(rawId) : undefined,
  );
  if (id.success) return { kind: 'id', id: id.value.value };
  return label && !PLACEHOLDER.test(label) ? { kind: 'name', name: label } : undefined;
}

function selectionKey(selection: RvpShipmentPrintLabelSelection | undefined): string {
  if (!selection) return '';
  return selection.kind === 'id' ? `id:${selection.id}` : `name:${selection.name.toLowerCase()}`;
}

function visible(element: HTMLElement): boolean {
  return (
    !element.closest('[hidden],[aria-hidden="true"]') &&
    element.getClientRects().length > 0 &&
    element.ownerDocument.defaultView?.getComputedStyle(element).visibility !== 'hidden'
  );
}

function text(element: Element): string {
  return (element.textContent ?? '').trim().replace(/\s+/g, ' ');
}

function createButton(document: Document, validate: HTMLButtonElement): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = [validate.className, 'valmo-rvp-print-button'].filter(Boolean).join(' ');
  validate.after(button);
  return button;
}

function setBusy(button: HTMLButtonElement, busy: boolean): void {
  const label = busy ? 'Preparing labels…' : ACTION_TEXT;
  if (button.textContent !== label) button.textContent = label;
  button.disabled = busy;
  button.setAttribute('aria-busy', String(busy));
}

/** Opens print once, only after the complete renderer document passes readiness checks. */
export function createRvpShipmentPrintLabelPrint(
  document: Document,
  scheduler: RvpShipmentPrintLabelScheduler,
): RvpShipmentPrintLabelPrint {
  return (prepared, signal, isCurrent) =>
    printInFrame(document, scheduler, prepared, signal, isCurrent);
}

function printInFrame(
  document: Document,
  scheduler: RvpShipmentPrintLabelScheduler,
  prepared: RvpShipmentPrintLabelPrepared,
  signal: AbortSignal,
  isCurrent: () => boolean,
): Promise<RvpShipmentPrintLabelResult<'handed-off'>> {
  if (signal.aborted) return Promise.resolve(fail('route-disposed'));
  return new Promise((resolve) => {
    const frame = document.createElement('iframe');
    frame.className = 'valmo-rvp-print-frame';
    frame.title = 'RVP shipment labels';
    frame.setAttribute('aria-hidden', 'true');
    frame.setAttribute('sandbox', 'allow-same-origin allow-modals');
    frame.tabIndex = -1;
    let isDone = false;
    let isCommitted = false;
    let hasReturned = false;
    let hasAfterPrint = false;
    let target: Window | null = null;
    let cancelCleanup = (): void => undefined;
    const cancelReady = scheduler.schedule(
      () => finish(fail('print-frame-unavailable')),
      FRAME_READY_MS,
    );
    const abort = (): void => {
      if (!isCommitted) finish(fail('route-disposed'));
    };
    const afterPrint = (): void => {
      hasAfterPrint = true;
      if (hasReturned) finish({ success: true, value: 'handed-off' });
    };
    function finish(result: RvpShipmentPrintLabelResult<'handed-off'>): void {
      if (isDone) return;
      isDone = true;
      cancelReady();
      cancelCleanup();
      signal.removeEventListener('abort', abort);
      target?.removeEventListener('afterprint', afterPrint);
      frame.remove();
      resolve(result);
    }
    async function loadAndPrint(): Promise<void> {
      if (isDone) return;
      target = frame.contentWindow;
      const output = frame.contentDocument;
      if (!target || !output) {
        finish(fail('print-frame-unavailable'));
        return;
      }
      await output.fonts?.ready;
      await Promise.all([...output.images].map((image) => image.decode()));
      if (isDone || signal.aborted) return;
      if (!isCurrent()) {
        finish(fail('stale-selection'));
        return;
      }
      const layoutFailure = checkPrintLayout(output, target, prepared.count);
      if (layoutFailure) {
        finish(fail(layoutFailure));
        return;
      }
      target.addEventListener('afterprint', afterPrint, { once: true });
      isCommitted = true;
      cancelReady();
      cancelCleanup = scheduler.schedule(() => finish(fail('print-unconfirmed')), FRAME_CLEANUP_MS);
      target.print();
      hasReturned = true;
      if (hasAfterPrint) afterPrint();
    }
    signal.addEventListener('abort', abort, { once: true });
    frame.addEventListener('error', () => finish(fail('print-frame-unavailable')), { once: true });
    frame.addEventListener(
      'load',
      () => void loadAndPrint().catch(() => finish(fail('print-unavailable'))),
      { once: true },
    );
    try {
      frame.srcdoc = prepared.html;
      document.body.append(frame);
    } catch {
      finish(fail('print-frame-unavailable'));
    }
  });
}

function checkPrintLayout(
  output: Document,
  target: Window,
  expected: number,
): RvpShipmentPrintLabelFailureCode | undefined {
  const labels = [...output.querySelectorAll<HTMLElement>('body > .label')];
  if (expected < 1 || labels.length !== expected) return 'print-frame-unavailable';
  for (const [index, label] of labels.entries()) {
    const style = target.getComputedStyle(label);
    if (style.breakInside !== 'avoid' || (index < expected - 1 && style.breakAfter !== 'page')) {
      return 'print-styles-unavailable';
    }
    if (!fitRvpShipToAddress(label, FRAME_HEIGHT_PX, () => fitsLabelStock(label))) {
      return 'print-layout-overflow';
    }
  }
  return undefined;
}

function fitsLabelStock(label: HTMLElement): boolean {
  const bounds = label.getBoundingClientRect();
  return (
    bounds.width > 0 &&
    bounds.width <= FRAME_WIDTH_PX + LAYOUT_TOLERANCE_PX &&
    bounds.height > 0 &&
    bounds.height <= FRAME_HEIGHT_PX + LAYOUT_TOLERANCE_PX &&
    label.scrollWidth <= Math.ceil(bounds.width) + SCROLL_ROUNDING_TOLERANCE_PX &&
    label.scrollHeight <= Math.ceil(bounds.height) + SCROLL_ROUNDING_TOLERANCE_PX &&
    [...label.querySelectorAll('.symbol')].every(
      (symbol) => symbol.getBoundingClientRect().width > 0,
    )
  );
}

/** Recreates the Console's bottom-right error toast without using its private notifier. */
export function createRvpShipmentPrintLabelToast(
  document: Document,
  scheduler: RvpShipmentPrintLabelScheduler,
): {
  readonly notify: RvpShipmentPrintLabelNotify;
  readonly clear: () => void;
} {
  let toast: HTMLElement | undefined;
  let cancel = (): void => undefined;
  const clear = (): void => {
    cancel();
    toast?.remove();
    toast = undefined;
  };
  const notify: RvpShipmentPrintLabelNotify = (reason) => {
    if (reason === 'route-disposed') return;
    clear();
    const panel = document.createElement('div');
    panel.className = 'valmo-rvp-print-toast';
    const alert = document.createElement('div');
    alert.setAttribute('role', 'alert');
    const title = document.createElement('strong');
    title.textContent = 'Error';
    const message = document.createElement('p');
    message.textContent = ERROR_TEXT[reason];
    alert.append(title, message);
    const close = document.createElement('button');
    close.type = 'button';
    close.setAttribute('aria-label', 'Dismiss error');
    close.textContent = '×';
    close.addEventListener('click', clear);
    setupToastTimer(panel, scheduler, clear, (next) => {
      cancel = next;
    });
    panel.append(alert, close);
    document.body.append(panel);
    toast = panel;
  };
  return { notify, clear };
}

function setupToastTimer(
  panel: HTMLElement,
  scheduler: RvpShipmentPrintLabelScheduler,
  clear: () => void,
  storeCancel: (fn: () => void) => void,
): void {
  let isHovered = false;
  let hasFocus = false;
  let cancel = (): void => undefined;
  const update = (): void => {
    cancel();
    if (!isHovered && !hasFocus) cancel = scheduler.schedule(clear, TOAST_MS);
    storeCancel(cancel);
  };
  panel.addEventListener('mouseenter', () => {
    isHovered = true;
    update();
  });
  panel.addEventListener('mouseleave', () => {
    isHovered = false;
    update();
  });
  panel.addEventListener('focusin', () => {
    hasFocus = true;
    update();
  });
  panel.addEventListener('focusout', () => {
    hasFocus = false;
    update();
  });
  update();
}

const PICKER_REQUEST = 'valmo:read-drs-picker-identity';
const PICKER_REPLY = 'data-valmo-drs-picker-id';
const UNCOMMITTED = 'uncommitted';
const EDITABLE_PICKER_SELECTOR = 'input[type="text"][placeholder="Select Delivery Executive"]';
const REACT_FIBER_PREFIX = '__reactFiber$';
const MAX_FIBER_DEPTH = 12;
const MAX_ROOT_DEPTH = 128;
const HOST_ROOT_TAG = 3;

/** Reads the host's committed ID on demand; the editable search field only exposes its label. */
function readDrsPickerIdentity(picker: HTMLInputElement): string | null {
  if (!picker.matches(EDITABLE_PICKER_SELECTOR)) return null;
  picker.removeAttribute(PICKER_REPLY);
  try {
    picker.dispatchEvent(new Event(PICKER_REQUEST, { bubbles: true }));
    return picker.getAttribute(PICKER_REPLY);
  } finally {
    picker.removeAttribute(PICKER_REPLY);
  }
}

/** Replies in the page world without modifying React state or observing requests. */
export function publishDrsPickerIdentity(event: Event): void {
  const picker = event.target;
  if (!(picker instanceof HTMLInputElement) || !picker.matches(EDITABLE_PICKER_SELECTOR)) return;
  if (picker.ownerDocument.defaultView?.location.pathname !== ROUTE || !isExecutivePicker(picker)) {
    return;
  }
  const id = findCommittedRiderId(picker);
  if (id !== undefined) picker.setAttribute(PICKER_REPLY, id);
}

function isExecutivePicker(picker: HTMLInputElement): boolean {
  for (
    let group = picker.parentElement;
    group && group !== document.body;
    group = group.parentElement
  ) {
    if (group.querySelectorAll(EDITABLE_PICKER_SELECTOR).length !== 1) return false;
    const actions = [...group.querySelectorAll('button')];
    const validation = actions.filter((button) => button.textContent?.trim() === 'Validate FE');
    if (validation.length) {
      return (
        validation.length === 1 && actions.some((button) => button.ariaLabel === 'Re-sync Data')
      );
    }
  }
  return false;
}

function readProperty(target: unknown, key: PropertyKey): unknown {
  if (typeof target !== 'object' || target === null) return undefined;
  return Object.getOwnPropertyDescriptor(target, key)?.value;
}

function findCommittedRiderId(picker: HTMLInputElement): string | undefined {
  const key = Object.getOwnPropertyNames(picker).find((name) =>
    name.startsWith(REACT_FIBER_PREFIX),
  );
  if (!key) return undefined;
  const host = readProperty(picker, key);
  const current = findPickerOwner(host, picker);
  const alternate = findPickerOwner(readProperty(host, 'alternate'), picker);
  if (!current && !alternate) return undefined;
  if (current === alternate) return riderIdFrom(current, picker);
  const firstId = riderIdFrom(current, picker);
  const secondId = riderIdFrom(alternate, picker);
  if (firstId === secondId) return firstId;
  const isFirstCurrent = belongsToCurrentRoot(current);
  const isSecondCurrent = belongsToCurrentRoot(alternate);
  if (isFirstCurrent === isSecondCurrent) return undefined;
  return isFirstCurrent ? firstId : secondId;
}

function findPickerOwner(host: unknown, picker: HTMLInputElement): unknown {
  let fiber = host;
  for (let depth = 0; fiber && depth < MAX_FIBER_DEPTH; depth += 1) {
    const props = readProperty(fiber, 'memoizedProps');
    if (isPickerOwner(props, fiber, picker)) return fiber;
    fiber = readProperty(fiber, 'return');
  }
  return undefined;
}

function isPickerOwner(props: unknown, fiber: unknown, picker: HTMLInputElement): boolean {
  const wrapper = readProperty(readProperty(fiber, 'child'), 'stateNode');
  return (
    readProperty(props, 'placeholder') === picker.placeholder &&
    Array.isArray(readProperty(props, 'options')) &&
    wrapper instanceof HTMLElement &&
    wrapper.contains(picker)
  );
}

function riderIdFrom(owner: unknown, picker: HTMLInputElement): string | undefined {
  const props = readProperty(owner, 'memoizedProps');
  const wrapper = readProperty(readProperty(owner, 'child'), 'stateNode');
  if (!(wrapper instanceof HTMLElement)) return undefined;
  const value = readProperty(props, 'value');
  if (value === null || wrapper.querySelector('[role="listbox"]')) return UNCOMMITTED;
  const options = readProperty(props, 'options');
  if (typeof value !== 'string' || !/^\d+$/.test(value) || !Array.isArray(options))
    return undefined;
  const matching = options.filter((option) => readProperty(option, 'value') === value);
  const [option] = matching;
  return matching.length === 1 && readProperty(option, 'label') === picker.value
    ? value
    : undefined;
}

function belongsToCurrentRoot(owner: unknown): boolean {
  // React can share a child across parent alternates during a bailout.
  const candidates = [owner];
  const seen = new Set<unknown>();
  while (candidates.length && seen.size < MAX_ROOT_DEPTH) {
    const fiber = candidates.pop();
    if (!fiber || seen.has(fiber)) continue;
    seen.add(fiber);
    if (readProperty(fiber, 'tag') === HOST_ROOT_TAG) {
      if (readProperty(readProperty(fiber, 'stateNode'), 'current') === fiber) return true;
      continue;
    }
    const parent = readProperty(fiber, 'return');
    for (const candidate of [parent, readProperty(parent, 'alternate')]) {
      if (hasFiberChild(candidate, fiber)) candidates.push(candidate);
    }
  }
  return false;
}

function hasFiberChild(parent: unknown, child: unknown): boolean {
  let sibling = readProperty(parent, 'child');
  for (let count = 0; sibling && count < MAX_ROOT_DEPTH; count += 1) {
    if (sibling === child) return true;
    sibling = readProperty(sibling, 'sibling');
  }
  return false;
}

const ADDRESS_SELECTOR = '[data-rvp-ship-to-address]';
const ELLIPSIS = '…';

/** Returns the longest fitting whole-word prefix, preserving internal whitespace. */
function selectClippedAddress(
  original: string,
  fits: (candidate: string) => boolean,
): string | undefined {
  if (!fits(ELLIPSIS)) return undefined;
  const words = [...original.matchAll(/\S+/gu)];
  for (const word of words.reverse()) {
    const candidate = original.slice(0, word.index + word[0].length).trimEnd() + ELLIPSIS;
    if (candidate.length <= original.trimEnd().length && fits(candidate)) return candidate;
  }
  return ELLIPSIS;
}

/** Fits only the staged address; restores it when truncation cannot rescue the label. */
function fitRvpShipToAddress(
  label: HTMLElement,
  printableHeight: number,
  fitsLabel: () => boolean,
): boolean {
  if (fitsLabel()) return true;
  const addresses = label.querySelectorAll<HTMLElement>(ADDRESS_SELECTOR);
  const address = addresses.item(0);
  if (addresses.length !== 1 || !address) return false;
  const printableBottom = label.getBoundingClientRect().top + printableHeight;
  if (address.getBoundingClientRect().bottom <= printableBottom) return false;
  return fitAddressText(address, printableBottom, fitsLabel);
}

function fitAddressText(
  address: HTMLElement,
  printableBottom: number,
  fitsLabel: () => boolean,
): boolean {
  const original = address.textContent;
  if (!original?.trim()) return false;
  const clipped = selectClippedAddress(original, (candidate) => {
    address.textContent = candidate;
    return address.getBoundingClientRect().bottom <= printableBottom && fitsLabel();
  });
  address.textContent = clipped ?? original;
  return clipped !== undefined;
}
