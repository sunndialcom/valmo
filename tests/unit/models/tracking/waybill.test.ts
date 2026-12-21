import { describe, expect, it } from 'vitest';
import {
  parseWaybillNo,
  WaybillBridgeFocusReturnMessageSchema,
  WaybillBridgeOpenMessageSchema,
} from '../../../../src/models/tracking/waybill';

describe('tracking/waybill model', () => {
  it.each([
    ['VL0086428064436', 'VL0086428064436'],
    ['  vl0086410143370  ', 'VL0086410143370'],
    ['VL0000000000001', 'VL0000000000001'],
  ])('parses valid waybill %s -> %s', (input, expected) => {
    const result = parseWaybillNo(input);
    expect(result).toEqual({ success: true, value: { value: expected } });
  });

  it.each([
    '',
    '   ',
    'VL123',
    'AB0086428064436',
    'VL00864280644360',
    'VL008642806443A',
    'VL0086428064436\n',
    123456,
    null,
    undefined,
  ])('rejects invalid waybill %p', (input) => {
    expect(parseWaybillNo(input)).toEqual({ success: false, reason: 'invalid-waybill' });
  });

  it('validates bridge open and close messages', () => {
    expect(
      WaybillBridgeOpenMessageSchema.safeParse({
        type: 'valmo:open-waybill-tracking',
        requestId: 'req-1',
        waybillNo: 'vl0086428064436',
      }),
    ).toEqual({
      success: true,
      data: {
        type: 'valmo:open-waybill-tracking',
        requestId: 'req-1',
        waybillNo: 'VL0086428064436',
      },
    });

    expect(
      WaybillBridgeFocusReturnMessageSchema.safeParse({
        type: 'valmo:waybill-tracking-closed',
        requestId: 'req-1',
      }).success,
    ).toBe(true);

    expect(
      WaybillBridgeOpenMessageSchema.safeParse({
        type: 'other',
        requestId: 'req-1',
        waybillNo: 'VL0086428064436',
      }).success,
    ).toBe(false);
  });
});
