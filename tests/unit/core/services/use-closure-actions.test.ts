import { afterEach, describe, expect, it } from 'vitest';
import { shouldShowPrintLabelButton } from '~/core/services/closure/use-closure-actions';

const resetDocument = (): void => {
  document.body.replaceChildren();
};

afterEach(resetDocument);

describe('Print Label visibility', () => {
  it('hides for selected Scan Undel Shipments mode', () => {
    document.body.innerHTML = `
      <button>Validate FE</button>
      <button>Re-sync Data</button>
      <input type="text" placeholder="Select Delivery Executive" value="Scan Undel Shipments" />
      <table><tr data-waybill="VLR08327005026"><td>VLR08327005026</td></tr></table>
    `;

    expect(shouldShowPrintLabelButton(document)).toBe(false);
  });

  it('shows after Scan RVP Shipments is selected without requiring a waybill row', () => {
    document.body.innerHTML = `
      <button>Validate FE</button>
      <button>Re-sync Data</button>
      <input type="text" placeholder="Select Delivery Executive" value="Scan RVP Shipments" />
    `;

    expect(shouldShowPrintLabelButton(document)).toBe(true);
  });

  it('does not show while the RVP option is only visible in the open menu', () => {
    document.body.innerHTML = `
      <button role="combobox" aria-expanded="true">Select Delivery Executive</button>
      <div role="listbox">
        <button role="option">Scan Undel Shipments</button>
        <button role="option">Scan RVP Shipments</button>
      </div>
    `;

    expect(shouldShowPrintLabelButton(document)).toBe(false);
  });
});
