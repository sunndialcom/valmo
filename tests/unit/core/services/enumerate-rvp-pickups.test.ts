import { describe, expect, it } from 'vitest';
import { enumerateRvpPickups } from '~/core/services/closure/enumerate-rvp-pickups';
import type { ClosureConsignment } from '~/core/models/closure';

const consignment = (waybillNo: string, returnType?: string): ClosureConsignment => ({
  waybillNo,
  returnType,
});

describe('enumerateRvpPickups', () => {
  it('returns all seven unique RVP pickups across closure and DOM sources', () => {
    const closure = [
      consignment('VLR1'),
      consignment('VLR2'),
      consignment('VLR3'),
      consignment('VLR4'),
      consignment('VL-RETURN-5', 'RVP'),
    ];
    const result = enumerateRvpPickups(closure, [
      { waybillNo: 'VLR6', source: 'dom', order: 0 },
      { waybillNo: 'VLR7', source: 'dom', order: 1 },
      { waybillNo: 'VLR2', source: 'dom', order: 2 },
    ], 7);

    expect(result.complete).toBe(true);
    expect(result.pickups.map((item) => item.waybillNo)).toEqual([
      'VLR1', 'VLR2', 'VLR3', 'VLR4', 'VL-RETURN-5', 'VLR6', 'VLR7',
    ]);
    expect(result.diagnostics.duplicateCount).toBe(1);
  });

  it('reports an incomplete count instead of allowing a partial batch', () => {
    const result = enumerateRvpPickups([
      consignment('VLR1'),
      consignment('VLR2'),
    ], [], 7);

    expect(result.complete).toBe(false);
    expect(result.pickups).toHaveLength(2);
    expect(result.diagnostics.expectedCount).toBe(7);
  });

  it('rejects forward shipments without return classification', () => {
    const result = enumerateRvpPickups([
      consignment('VL123'),
      consignment('VL-RETURN-1', 'RTO'),
    ]);

    expect(result.pickups.map((item) => item.waybillNo)).toEqual(['VL-RETURN-1']);
    expect(result.diagnostics.rejectedCount).toBe(1);
  });
});
