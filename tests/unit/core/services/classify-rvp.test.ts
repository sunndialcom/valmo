import { describe, expect, it } from 'vitest';
import { classifyRvp } from '~/core/services/closure/classify-rvp';

describe('classifyRvp', () => {
  it('selects unique RVP waybills and excludes forward waybills', () => {
    const result = classifyRvp([
      { waybillNo: 'VL0086' },
      { waybillNo: 'VLR0001' },
      { waybillNo: 'vlr0001' },
      { waybillNo: 'VLR0002', returnType: 'RVP' },
    ]);
    expect(result.map((item) => item.waybillNo)).toEqual(['VLR0001', 'VLR0002']);
  });
});
