// src/core/services/closure/use-closure-actions.ts
import { createPrintLabelButton, type PrintLabelButtonController } from '~/core/components/print-label-button';

const normalizeText = (value: string | null | undefined): string =>
  value?.replace(/\s+/g, ' ').trim().toLowerCase() ?? '';

export interface PrintLabelDiagnostics {
  readonly modeCandidates: readonly string[];
  readonly selectedCandidates: readonly string[];
  readonly hasRvpWaybill: boolean;
  readonly shouldShow: boolean;
}

const readCurrentMode = (document: Document): string[] => {
  const selectedOptions = [...document.querySelectorAll<HTMLElement>(
    '[role="option"][aria-selected="true"], [role="option"][aria-checked="true"], option:checked',
  )];
  const selectedControls = [...document.querySelectorAll<HTMLElement>(
    '[role="combobox"][aria-expanded="false"], select, input[readonly], input:not([type="text"]), input[placeholder="Select Delivery Executive"]',
  )].filter((element) => {
    const value = normalizeText((element as HTMLInputElement).value);
    return value === 'scan rvp shipments' || value === 'scan undel shipments';
  });
  return [...selectedOptions, ...selectedControls]
    .map((element) => normalizeText(
      element.textContent || (element as HTMLInputElement).value,
    ))
    .filter(Boolean);
};

const hasRvpWaybill = (document: Document): boolean =>
  [...document.querySelectorAll<HTMLElement>(
    '[data-waybill], [data-waybill-no], tr, [role="row"]',
  )].some((row) => /\bVLR[A-Z0-9]+\b/i.test(row.textContent ?? '')
    || Boolean(row.dataset.waybill ?? row.dataset.waybillNo));

export const getPrintLabelDiagnostics = (document: Document): PrintLabelDiagnostics => {
  const selectedCandidates = readCurrentMode(document);
  const modeCandidates = [...document.querySelectorAll<HTMLElement>(
    'button, [role="option"], [role="menuitem"]',
  )]
    .map((element) => normalizeText(element.textContent))
    .filter(Boolean);
  const hasRvp = hasRvpWaybill(document);
  const hasRvpMode = selectedCandidates.includes('scan rvp shipments');
  const hasUndelMode = selectedCandidates.includes('scan undel shipments');
  return {
    modeCandidates,
    selectedCandidates,
    hasRvpWaybill: hasRvp,
    shouldShow: hasRvpMode && !hasUndelMode,
  };
};

export const shouldShowPrintLabelButton = (document: Document): boolean =>
  getPrintLabelDiagnostics(document).shouldShow;

export const attachPrintLabelButton = (
  document: Document,
  onClick: () => void,
): PrintLabelButtonController | undefined => {
  const diagnostics = getPrintLabelDiagnostics(document);
  if (!diagnostics.shouldShow) return undefined;
  const resync = [...document.querySelectorAll<HTMLButtonElement>('button')]
    .find((button) => normalizeText(button.textContent) === 're-sync data');
  const modeControl = [...document.querySelectorAll<HTMLElement>(
    '[role="combobox"], select, input[readonly], input:not([type="text"]), input[placeholder="Select Delivery Executive"]',
  )].find((element) => normalizeText(
    element.textContent || (element as HTMLInputElement).value,
  ) === 'scan rvp shipments');
  const actionGroup = resync?.parentElement ?? modeControl?.parentElement;
  const anchor = actionGroup ?? document.querySelector<HTMLElement>(
    '#tab-drs-closure',
  )?.parentElement;
  if (!anchor) return undefined;
  const existing = document.querySelector<HTMLButtonElement>(
    '[data-valmo-extension="print-label-button"]',
  );
  if (existing?.isConnected) return undefined;
  const controller = resync
    ? createPrintLabelButton(document, resync, onClick)
    : createPrintLabelButton(document, document.createElement('button'), onClick);
  if (resync?.parentElement === anchor) {
    resync.insertAdjacentElement('afterend', controller.element);
  } else if (modeControl?.parentElement === anchor) {
    modeControl.insertAdjacentElement('afterend', controller.element);
  } else {
    anchor.append(controller.element);
  }
  return controller;
};
