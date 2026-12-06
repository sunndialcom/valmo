// src/core/components/print-label-button.ts
const EXTENSION_BUILD = '0.1.1-svg-20261206';
export interface PrintLabelButtonController {
  readonly element: HTMLButtonElement;
  setBusy(isBusy: boolean): void;
  dispose(): void;
}

const copyNativeStyles = (button: HTMLButtonElement, reference: HTMLButtonElement): void => {
  const styles = window.getComputedStyle(reference);
  const properties = [
    'backgroundColor', 'color', 'border', 'borderRadius', 'fontFamily', 'fontSize',
    'fontWeight', 'lineHeight', 'padding', 'height', 'minHeight', 'boxShadow',
    'transition', 'cursor', 'display', 'alignItems', 'justifyContent',
  ] as const;
  for (const property of properties) button.style[property] = styles[property];
  button.style.marginLeft = styles.marginLeft || '12px';
  button.style.whiteSpace = 'nowrap';
}

export const createPrintLabelButton = (
  document: Document,
  reference: HTMLButtonElement,
  onClick: () => void,
): PrintLabelButtonController => {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Print Label';
  button.dataset.valmoExtension = 'print-label-button';
  button.dataset.build = EXTENSION_BUILD;
  button.title = `Valmo extension ${EXTENSION_BUILD}`;
  copyNativeStyles(button, reference);
  button.addEventListener('click', onClick);
  return {
    element: button,
    setBusy: (busy) => {
      button.disabled = busy;
      button.setAttribute('aria-busy', String(busy));
      button.textContent = busy ? 'Preparing Labels…' : 'Print Label';
    },
    dispose: () => button.remove(),
  };
};
