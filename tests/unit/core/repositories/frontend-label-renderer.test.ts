import { describe, expect, it, vi } from 'vitest';
import bwipjs from 'bwip-js/browser';
import {
  renderRvpLabelHtml,
  type BarcodeRenderOptions,
  type BarcodeRenderer,
} from '~/core/repositories/frontend-label-printer';

import syntheticMetadata from '../../../fixtures/rvp-native-contract-synthetic.json';

const fixture = {
  returnCode: 'RET-01',
  customerId: 42,
  waybillNo: 'VLRTEST123456',
  parentOrderId: 'ORDER-TEST-91',
  packetId: 'PACKET-TEST-1',
  shipperAddress: '12 Test Road <Warehouse>',
  sellerName: 'Test Seller & Sons',
  sellerGST: 'GST-TEST',
  consigneeName: 'Test Recipient',
  consigneeAddress: '99 Sample Street',
  invoiceNumber: 'INV-TEST-9',
  bookingDate: '2025-02-03T00:00:00.000Z',
  desc: 'Sample Product',
  quantity: 2,
  employeeCode: 'FE-TEST',
  orderValue: 125,
  gst: 18,
};

const createSvgRenderer = (): {
  readonly renderer: BarcodeRenderer;
  readonly calls: BarcodeRenderOptions[];
} => {
  const calls: BarcodeRenderOptions[] = [];
  return {
    calls,
    renderer: {
      toCanvas: vi.fn(() => {
        throw new Error('Canvas renderer must not be used by the SVG test fake.');
      }),
      toSVG: vi.fn((options: BarcodeRenderOptions) => {
        calls.push(options);
        return '<svg xmlns="http://www.w3.org/2000/svg"></svg>';
      }),
      raw: ({ bcid }) => bcid === 'code128'
        ? [{ sbs: [2, 1, 3, 1] }]
        : [{ pixx: 16 }],
    },
  };
};

describe('renderRvpLabelHtml', () => {
  it('measures and renders production barcodes through the supported SVG API', () => {
    const code128 = {
      bcid: 'code128' as const,
      text: '123456789012',
      scale: 1,
      height: 1,
      includetext: false,
      textxalign: 'center' as const,
    };
    const datamatrix = {
      bcid: 'datamatrix' as const,
      text: '123456789012',
      scale: 1,
      height: 1,
      includetext: false,
      textxalign: 'center' as const,
    };

    expect(bwipjs.raw(code128)).toHaveLength(1);
    expect(bwipjs.raw(datamatrix)).toHaveLength(1);
    expect(bwipjs.toSVG({ ...code128, scale: 4, height: 40, includetext: false, textxalign: 'center', rotate: 'R' }))
      .toContain('<svg');
  });

  it('defaults to the legacy route layout shown in the print screenshot', () => {
    const { renderer } = createSvgRenderer();
    const html = renderRvpLabelHtml(fixture, 'legacy', document, renderer);

    expect(html).toContain('class="rvp-label-legacy"');
    expect(html).toContain('RVP');
    expect(html).toContain('Return Code:');
    expect(html).toContain('Packet ID:');
    expect(html).not.toContain('Ecom Express Pvt Ltd.');
  });

  it('renders the captured DRS Ecom structure only when explicitly selected', () => {
    const { renderer } = createSvgRenderer();
    const html = renderRvpLabelHtml(fixture, 'ecom', document, renderer);

    expect(html).toContain('class="rvp-label-ecom"');
    expect(html).toContain('Customer Order Id');
    expect(html).toContain('Customer Order Id Code128');
    expect(html).toContain('Ecom Express Pvt Ltd.');
    expect(html).toContain('Seller GSTIN');
    expect(html).toContain('Product Description');
    expect(html).not.toContain('Return Code:');
  });

  it('renders V2 symbols for alphanumeric waybills when raw sizing rejects them', () => {
    const html = renderRvpLabelHtml(fixture, 'v2', document, bwipjs);

    expect(html).toContain('data-slot="label-v2"');
    expect(html).toContain('data-slot="barcode-h"');
    expect(html).toContain('data-slot="datamatrix"');
    expect(html).toContain('data-slot="barcode-v"');
  });

  it('renders the captured native V2 narrow-stock structure for alphanumeric waybills', () => {
    const { renderer, calls } = createSvgRenderer();
    const html = renderRvpLabelHtml(fixture, 'v2', document, renderer);

    expect(html).toContain('data-slot="label-v2"');
    expect(html).toContain('data-stock="narrow"');
    expect(html).toContain('data-slot="barcode-h"');
    expect(html).toContain('data-slot="datamatrix"');
    expect(html).toContain('data-slot="rail"');
    expect(calls.filter(({ bcid }) => bcid === 'code128')).toHaveLength(2);
    expect(calls.filter(({ bcid }) => bcid === 'datamatrix')).toHaveLength(1);
    expect(calls.every(({ scale, includetext }) => scale === 4 && !includetext)).toBe(true);
  });

  it('renders V2 wide stock for numeric waybills', async () => {
    const { renderer } = createSvgRenderer();
    const waybillNo = '123456789';
    const html = renderRvpLabelHtml({ ...fixture, waybillNo }, 'v2', document, renderer);
    const { getRvpPrintStyles } = await import('~/core/repositories/frontend-label-printer');

    expect(html).toContain('data-stock="wide"');
    expect(html).not.toContain('data-slot="rail"');
    expect(getRvpPrintStyles(waybillNo)).toContain('7.5in 6in');
  });

  it('renders the legacy RVP layout only when explicitly selected', () => {
    const { renderer } = createSvgRenderer();
    const html = renderRvpLabelHtml(fixture, 'legacy', document, renderer);

    expect(html).toContain('class="rvp-label-legacy"');
    expect(html).toContain('data-waybill="VLRTEST123456"');
    expect(html).toContain('<h1>RVP</h1>');
    expect(html).toContain('<h3>AWB:</h3>');
    expect(html).toContain('VLRTEST123456');
    expect(html).toContain('Order ID:');
    expect(html).toContain('ORDER-TEST-91');
    expect(html).toContain('Return Code:');
    expect(html).toContain('RET-01');
    expect(html).toContain('Packet ID:');
    expect(html).toContain('PACKET-TEST-1');
    expect(html).toContain('data:image/svg+xml;charset=utf-8');
    expect(html).toContain('Ship To:');
    expect(html).toContain('Test Seller &#38; Sons');
    expect(html).toContain('12 Test Road &#60;Warehouse&#62;');
    expect(html).not.toContain('Invoice Value');
    expect(html).not.toContain('Seller GSTIN');
  });

  it('uses native page sizes selected by waybill format', async () => {
    const { getRvpPrintStyles } = await import('~/core/repositories/frontend-label-printer');

    expect(getRvpPrintStyles('VLRTEST123')).toContain('3in 4in');
    expect(getRvpPrintStyles('123456789')).toContain('7.5in 6in');
    expect(getRvpPrintStyles('123456789')).toContain('margin: 10px');
  });

  it('uses separate native barcode settings for legacy and Ecom', () => {
    const legacy = createSvgRenderer();
    renderRvpLabelHtml(fixture, 'legacy', document, legacy.renderer);
    expect(legacy.calls.map(({ bcid, scale, height, includetext }) => ({
      bcid,
      scale,
      height,
      includetext,
    }))).toEqual([
      { bcid: 'datamatrix', scale: 3.5, height: 12, includetext: true },
      { bcid: 'code128', scale: 3, height: 16, includetext: true },
    ]);

    const ecom = createSvgRenderer();
    renderRvpLabelHtml(fixture, 'ecom', document, ecom.renderer);
    expect(ecom.calls.map(({ bcid, scale, height, includetext }) => ({
      bcid,
      scale,
      height,
      includetext,
    }))).toEqual([
      { bcid: 'code128', scale: 3, height: 6, includetext: true },
      { bcid: 'datamatrix', scale: 3, height: 8, includetext: true },
      { bcid: 'code128', scale: 1, height: 12, includetext: true },
    ]);
  });

  it('selects the captured Ecom branch and V2 for other DRS customers', async () => {
    const { selectRvpLabelVariant } = await import('~/core/repositories/frontend-label-printer');

    expect(selectRvpLabelVariant(22404)).toBe('ecom');
    expect(selectRvpLabelVariant(42)).toBe('v2');
    expect(selectRvpLabelVariant(undefined)).toBe('v2');
  });

  it('renders the sanitized captured-response contract fixture', () => {
    const { renderer } = createSvgRenderer();
    const html = renderRvpLabelHtml(
      syntheticMetadata,
      'ecom',
      document,
      renderer,
    );

    expect(html).toContain('Synthetic Seller');
    expect(html).toContain('Synthetic Product Description');
    expect(html).toContain('Customer Order Id');
    expect(html).toContain('data-waybill="VLRTEST123456"');
  });

  it('rejects metadata without a valid waybill', () => {
    expect(() => renderRvpLabelHtml({ sellerName: 'No waybill' })).toThrow();
  });
});
