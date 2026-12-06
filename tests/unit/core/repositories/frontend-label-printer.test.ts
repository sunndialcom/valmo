import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DomFrontendLabelPrinter,
  type BarcodeRenderer,
} from '~/core/repositories/frontend-label-printer';
import type { RvpPickup } from '~/core/services/closure/enumerate-rvp-pickups';

const pickup: RvpPickup = {
  waybillNo: 'VLR08327005026',
  source: 'closure',
  order: 0,
};

const metadata = {
  waybillNo: pickup.waybillNo,
  parentOrderId: 'ORDER-TEST-1',
  sellerName: 'Test Seller',
  shipperAddress: 'Test Origin',
  consigneeName: 'Test Recipient',
  consigneeAddress: 'Test Destination',
  desc: 'Test product',
  quantity: 1,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('DomFrontendLabelPrinter', () => {
  it('fetches per-waybill metadata and renders an RVP page without native scans', async () => {
    const fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => metadata,
    });
    vi.stubGlobal('fetch', fetch);

    const barcodeRenderer: BarcodeRenderer = {
      toCanvas: () => {
        throw new Error('SVG renderer test should not draw to canvas.');
      },
      toSVG: () => '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
      raw: ({ bcid }) => bcid === 'code128'
        ? [{ sbs: [2, 1, 3, 1] }]
        : [{ pixx: 16 }],
    };
    const result = await new DomFrontendLabelPrinter(
      barcodeRenderer,
      () => 'legacy',
    ).capture(pickup, document);

    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining(`${pickup.waybillNo}/print`),
      expect.objectContaining({ method: 'GET', credentials: 'include' }),
    );
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.value.waybillNo).toBe(pickup.waybillNo);
      expect(result.value.html).toContain('data-valmo-native-label');
      expect(result.value.html).toContain(pickup.waybillNo);
      expect(result.value.html).toContain('Test Seller');
      expect(result.value.html).toContain('data:image/svg+xml;charset=utf-8');
      expect(result.value.styles.length).toBeGreaterThan(0);
    }
  });

  it('rejects metadata for a different waybill', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ...metadata, waybillNo: 'VLROTHER' }),
    }));

    const result = await new DomFrontendLabelPrinter().capture(pickup, document);

    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.reason).toContain('another waybill');
  });
});
