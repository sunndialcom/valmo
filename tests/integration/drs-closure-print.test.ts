import { afterEach, describe, expect, it, vi } from 'vitest';
import { attachPrintLabelButton, shouldShowPrintLabelButton } from '~/core/services/closure/use-closure-actions';
import { initializeDrsClosureView } from '~/core/views/drs-closure-view';
import type { FrontendLabelPrinter } from '~/core/ports/frontend-label-printer';
import type { ClosureData } from '~/core/models/closure';
import { ok } from '~/core/models/common/result';

const setSelectedRvpContext = (): void => {
  document.body.innerHTML = `
    <main>
      <section aria-label="DRS Closure actions">
        <button>Validate FE</button>
        <button>Re-sync Data</button>
        <input type="text" placeholder="Select Delivery Executive" value="Scan RVP Shipments" />
      </section>
      <section aria-label="RVP Shipments">
        <table><tbody>
          <tr data-waybill="VLR08327005026"><td>VLR08327005026</td></tr>
        </tbody></table>
      </section>
      <input type="text" placeholder="Select Delivery Executive" value="Deepak Kumar" />
    </main>
  `;
};

afterEach(() => {
  document.body.replaceChildren();
});

describe('DRS closure print action', () => {
  it('inserts Print Label adjacent to Re-sync Data in selected RVP mode', () => {
    setSelectedRvpContext();

    const controller = attachPrintLabelButton(document, () => undefined);

    expect(document.body.textContent).toContain('Print Label');
    expect(controller?.element.isConnected).toBe(true);
    controller?.dispose();
  });

  it('keeps the action hidden while RVP is only an option in an open menu', () => {
    document.body.innerHTML = `
      <input type="text" placeholder="Select Delivery Executive" value="Scan Undel Shipments" aria-expanded="true" />
      <div role="listbox"><button role="option">Scan RVP Shipments</button></div>
    `;

    expect(shouldShowPrintLabelButton(document)).toBe(false);
    expect(attachPrintLabelButton(document, () => undefined)).toBeUndefined();
  });

  it('mounts before closure retrieval and does not fetch until the button is clicked', () => {
    setSelectedRvpContext();
    let fetchCount = 0;
    const closureData: ClosureData = {
      consignments: [],
      groups: [],
    };
    const dependencies = {
      riderRepository: {
        listClosureRiders: async () => ok([{ id: 123, name: 'Deepak Kumar' }]),
      },
      closureRepository: {
        get: async () => {
          fetchCount += 1;
          return ok(closureData);
        },
      },
      nativePrinter: {
        capture: vi.fn<FrontendLabelPrinter['capture']>(),
      } satisfies FrontendLabelPrinter,
    };

    const cleanup = initializeDrsClosureView(document, dependencies);

    expect(document.querySelector('[data-valmo-extension="print-label-button"]')).not.toBeNull();
    expect(fetchCount).toBe(0);
    cleanup();
  });

  it('resolves the selected rider ID before loading closure data on click', async () => {
    setSelectedRvpContext();
    const requestedUserIds: string[] = [];
    const closureData: ClosureData = { consignments: [], groups: [] };
    const dependencies = {
      riderRepository: {
        listClosureRiders: async () => ok([{ id: 123, name: 'Deepak Kumar' }]),
      },
      closureRepository: {
        get: async (userId: string) => {
          requestedUserIds.push(userId);
          return ok(closureData);
        },
      },
      nativePrinter: {
        capture: vi.fn<FrontendLabelPrinter['capture']>(),
      } satisfies FrontendLabelPrinter,
    };

    const cleanup = initializeDrsClosureView(document, dependencies);
    document.querySelector<HTMLButtonElement>(
      '[data-valmo-extension="print-label-button"]',
    )?.click();
    await vi.waitFor(() => expect(requestedUserIds).toEqual(['123']));

    expect(document.body.textContent).not.toContain(
      'Select a rider before printing labels.',
    );
    cleanup();
  });
});
