import { describe, expect, it } from 'vitest';
import { captureRvpLabels } from '~/core/services/closure/print-rvp-labels';
import type { FrontendLabelPrinter } from '~/core/ports/frontend-label-printer';
import type { RvpPickup } from '~/core/services/closure/enumerate-rvp-pickups';

const pickup = (waybillNo: string): RvpPickup => ({
  waybillNo,
  source: 'closure',
  order: 0,
});

describe('captureRvpLabels', () => {
  it('captures every pickup sequentially and reports failures', async () => {
    const calls: string[] = [];
    const printer: FrontendLabelPrinter = {
      capture: async (item) => {
        calls.push(item.waybillNo);
        if (item.waybillNo === 'VLR2') {
          return { success: false, error: { waybillNo: item.waybillNo, reason: 'failed' } };
        }
        return {
          success: true,
          value: {
            waybillNo: item.waybillNo,
            html: `<div>${item.waybillNo}</div>`,
            styles: [],
            cleanup: () => undefined,
          },
        };
      },
    };
    const result = await captureRvpLabels(
      document,
      [pickup('VLR1'), pickup('VLR2'), pickup('VLR3')],
      printer,
    );
    expect(calls).toEqual(['VLR1', 'VLR2', 'VLR3']);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error[0]?.waybillNo).toBe('VLR2');
  });
});
