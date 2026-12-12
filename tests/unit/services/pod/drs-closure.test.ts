import { describe, expect, it, vi } from 'vitest';
import {
  createRvpShipmentPrintLabelPreparation,
  renderRvpShipmentPrintLabels,
} from '../../../../src/services/pod/drs-closure';
import type {
  RvpShipmentPrintLabelData,
  RvpShipmentPrintLabelResult,
} from '../../../../src/models/pod/drs-closure';
import type {
  RvpShipmentPrintLabelReads,
  RvpShipmentPrintLabelScheduler,
} from '../../../../src/ports/pod/drs-closure';

const LABEL = { waybillNo: 'AWB-1', sellerName: 'Seller', shipperAddress: 'Address' };
const SELECTION = { kind: 'id', id: 42 } satisfies Parameters<
  RvpShipmentPrintLabelReads['resolve']
>[0];
const scheduler: RvpShipmentPrintLabelScheduler = {
  schedule: (callback, delay) => {
    const id = setTimeout(callback, delay);
    return () => clearTimeout(id);
  },
};

function fixture(count: number): {
  reads: RvpShipmentPrintLabelReads;
  render: ReturnType<
    typeof vi.fn<(labels: readonly RvpShipmentPrintLabelData[]) => { success: true; html: string }>
  >;
} {
  return {
    reads: {
      resolve: async () => ({ success: true, value: { value: 42 } }),
      shipments: async () => ({
        success: true,
        value: Array.from({ length: count }, (_, index) => ({ waybillNo: `AWB-${index}` })),
      }),
      metadata: async ({ waybillNo }) => ({ success: true, value: { ...LABEL, waybillNo } }),
    },
    render: vi.fn(() => ({ success: true, html: 'document' })),
  };
}

describe('RvpShipmentPrintLabel service', () => {
  it('limits concurrency to four and keeps snapshot order despite out-of-order returns', async () => {
    const { reads, render } = fixture(6);
    const releases = new Map<string, () => void>();
    const metadata: RvpShipmentPrintLabelReads['metadata'] = ({ waybillNo }) =>
      new Promise((resolve) => {
        releases.set(waybillNo, () => resolve({ success: true, value: { ...LABEL, waybillNo } }));
      });
    const prepare = createRvpShipmentPrintLabelPreparation({
      reads: { ...reads, metadata },
      render,
      scheduler,
    });
    const result = prepare(SELECTION, new AbortController().signal, () => true);
    await vi.waitFor(() => expect(releases.size).toBe(4));
    releases.get('AWB-3')?.();
    releases.get('AWB-2')?.();
    await vi.waitFor(() => expect(releases.size).toBe(6));
    for (const id of ['AWB-5', 'AWB-4', 'AWB-1', 'AWB-0']) releases.get(id)?.();
    expect(await result).toEqual({ success: true, value: { html: 'document', count: 6 } });
    expect(render).toHaveBeenCalledExactlyOnceWith(
      Array.from({ length: 6 }, (_, index) => ({ ...LABEL, waybillNo: `AWB-${index}` })),
    );
  });
  it('aborts sibling reads and never renders a partial batch', async () => {
    const { reads, render } = fixture(6);
    const signals: AbortSignal[] = [];
    const metadata = vi.fn<RvpShipmentPrintLabelReads['metadata']>(
      async ({ waybillNo }, signal) => {
        signals.push(signal);
        if (waybillNo !== 'AWB-0')
          return new Promise<RvpShipmentPrintLabelResult<RvpShipmentPrintLabelData>>(
            () => undefined,
          );
        return { success: false, reason: 'network' };
      },
    );
    const prepare = createRvpShipmentPrintLabelPreparation({
      reads: { ...reads, metadata },
      render,
      scheduler,
    });
    expect(await prepare(SELECTION, new AbortController().signal, () => true)).toEqual({
      success: false,
      reason: 'network',
    });
    expect(metadata).toHaveBeenCalledTimes(4);
    expect(signals.every((signal) => signal.aborted)).toBe(true);
    expect(render).not.toHaveBeenCalled();
  });
  it.each([
    [0, 'empty-batch'],
    [501, 'batch-too-large'],
  ] satisfies readonly (readonly [number, string])[])(
    'rejects %s rows before fetching metadata',
    async (count, reason) => {
      const { reads, render } = fixture(count);
      const metadata = vi.fn(reads.metadata);
      const prepare = createRvpShipmentPrintLabelPreparation({
        reads: { ...reads, metadata },
        render,
        scheduler,
      });
      expect(await prepare(SELECTION, new AbortController().signal, () => true)).toEqual({
        success: false,
        reason,
      });
      expect(metadata).not.toHaveBeenCalled();
    },
  );
  it('honors the job deadline even when a read ignores abort', async () => {
    vi.useFakeTimers();
    const { reads, render } = fixture(1);
    const prepare = createRvpShipmentPrintLabelPreparation({
      reads: { ...reads, resolve: () => new Promise(() => undefined) },
      render,
      scheduler,
    });
    const result = prepare(SELECTION, new AbortController().signal, () => true);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(await result).toEqual({ success: false, reason: 'timeout' });
    expect(render).not.toHaveBeenCalled();
  });
  it.each([100, 101, 500])(
    'renders %s pages and escapes shipment text',
    (count) => {
      const result = renderRvpShipmentPrintLabels(
        Array.from({ length: count }, () => ({ ...LABEL, sellerName: '<Seller>' })),
      );
      expect(result.success).toBe(true);
      if (!result.success) return;
      expect(result.html.match(/<section class="label">/g)).toHaveLength(count);
      expect(result.html).not.toContain('<Seller>');
    },
    30_000,
  );
  it('rejects a batch over the renderer ceiling', () => {
    expect(renderRvpShipmentPrintLabels(Array.from({ length: 501 }, () => LABEL))).toEqual({
      success: false,
      reason: 'invalid-input',
    });
  });
});
