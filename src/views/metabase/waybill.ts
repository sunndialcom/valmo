// src/views/metabase/waybill.ts
import {
  parseWaybillNo,
  WaybillBridgeFocusReturnMessageSchema,
} from '../../models/tracking/waybill';

const TARGET_HEADERS = new Set(['waybill_no', 'waybill no']);
const LINK_CLASS = 'valmo-waybill-link';
const ATTR_LINK = 'data-valmo-waybill-link';
const ATTR_VALUE = 'data-valmo-waybill-value';

export interface MetabaseWaybillLinksOptions {
  readonly consoleOrigin: string;
}

interface ActivatedCell {
  readonly requestId: string;
  readonly waybillNo: string;
  readonly element: HTMLTableCellElement;
}

/** Enhances waybill table cells inside Metabase question iframes and restores focus on close. */
export function createMetabaseWaybillLinks(
  document: Document,
  options: MetabaseWaybillLinksOptions,
): { readonly dispose: () => void } {
  const view = document.defaultView;
  if (!view) return { dispose: () => undefined };

  let isDisposed = false;
  let isScheduled = false;
  let lastActivated: ActivatedCell | undefined;

  const enhanceAll = (): void => {
    if (isDisposed) return;
    for (const table of document.querySelectorAll('table')) {
      enhanceTable(table, view);
    }
  };

  const scheduleEnhance = (): void => {
    if (isScheduled || isDisposed) return;
    isScheduled = true;
    queueMicrotask(() => {
      isScheduled = false;
      enhanceAll();
    });
  };

  const activateCell = (cell: HTMLTableCellElement): void => {
    const raw = cell.getAttribute(ATTR_VALUE) ?? cell.textContent ?? '';
    const parsed = parseWaybillNo(raw);
    if (!parsed.success) return;

    const requestId = createRequestId(view);
    lastActivated = { requestId, waybillNo: parsed.value.value, element: cell };
    view.parent.postMessage(
      {
        type: 'valmo:open-waybill-tracking',
        requestId,
        waybillNo: parsed.value.value,
      },
      options.consoleOrigin,
    );
  };

  const onClick = (event: MouseEvent): void => {
    const cell = findEnhancedCell(event.target, view);
    if (!cell) return;
    event.preventDefault();
    activateCell(cell);
  };

  const onKeydown = (event: KeyboardEvent): void => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const cell = findEnhancedCell(event.target, view);
    if (!cell) return;
    event.preventDefault();
    activateCell(cell);
  };

  const onMessage = (event: MessageEvent): void => {
    if (event.origin !== options.consoleOrigin || event.source !== view.parent) return;
    const parsed = WaybillBridgeFocusReturnMessageSchema.safeParse(event.data);
    if (!parsed.success || !lastActivated) return;
    if (parsed.data.requestId !== lastActivated.requestId) return;

    const target = lastActivated.element.isConnected
      ? lastActivated.element
      : findCellByWaybill(document, view, lastActivated.waybillNo);
    lastActivated = undefined;
    target?.focus({ preventScroll: true });
  };

  const observer = new view.MutationObserver(scheduleEnhance);
  observer.observe(document.body, { childList: true, subtree: true });
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', onKeydown);
  view.addEventListener('message', onMessage);
  enhanceAll();

  return {
    dispose: () => {
      isDisposed = true;
      observer.disconnect();
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKeydown);
      view.removeEventListener('message', onMessage);
      lastActivated = undefined;
    },
  };
}

function enhanceTable(table: HTMLTableElement, view: Window & typeof globalThis): void {
  const columnIndex = findWaybillColumnIndex(table);
  if (columnIndex < 0) return;

  const rows = table.querySelectorAll('tbody tr');
  for (const row of rows) {
    const cell = row.children.item(columnIndex);
    if (!(cell instanceof view.HTMLTableCellElement)) continue;
    enhanceCell(cell);
  }
}

function findWaybillColumnIndex(table: HTMLTableElement): number {
  const headers = table.querySelectorAll('thead th');
  for (let index = 0; index < headers.length; index += 1) {
    const text = normalizeHeaderText(headers[index]?.textContent ?? '');
    if (TARGET_HEADERS.has(text)) return index;
  }
  return -1;
}

function normalizeHeaderText(raw: string): string {
  return raw
    .replace(/[\u2191\u2193\u25b2\u25bc^v]+$/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function enhanceCell(cell: HTMLTableCellElement): void {
  const parsed = parseWaybillNo(cell.textContent ?? '');
  if (!parsed.success) return;
  if (
    cell.getAttribute(ATTR_LINK) === 'true' &&
    cell.getAttribute(ATTR_VALUE) === parsed.value.value
  ) {
    return;
  }
  cell.setAttribute(ATTR_LINK, 'true');
  cell.setAttribute(ATTR_VALUE, parsed.value.value);
  cell.setAttribute('role', 'button');
  cell.setAttribute('tabindex', '0');
  cell.setAttribute('aria-label', `Track waybill ${parsed.value.value}`);
  cell.classList.add(LINK_CLASS);
}

function findEnhancedCell(
  target: EventTarget | null,
  view: Window & typeof globalThis,
): HTMLTableCellElement | undefined {
  if (!(target instanceof view.Element)) return undefined;
  const cell = target.closest(`td[${ATTR_LINK}="true"]`);
  return cell instanceof view.HTMLTableCellElement ? cell : undefined;
}

function findCellByWaybill(
  document: Document,
  view: Window & typeof globalThis,
  waybillNo: string,
): HTMLTableCellElement | undefined {
  const cells = document.querySelectorAll(`td[${ATTR_LINK}="true"]`);
  for (const cell of cells) {
    if (cell.getAttribute(ATTR_VALUE) === waybillNo && cell instanceof view.HTMLTableCellElement) {
      return cell;
    }
  }
  return undefined;
}

function createRequestId(view: Window & typeof globalThis): string {
  if (typeof view.crypto?.randomUUID === 'function') {
    return view.crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
