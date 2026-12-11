import { describe, expect, it } from 'vitest';
import {
  parseRvpShipmentPrintLabelRiderId,
  RVP_SHIPMENT_PRINT_LABEL_MAX_LABELS,
} from '../../../../src/models/pod/drs-closure';

describe('RvpShipmentPrintLabel model', () => {
  it.each([0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, '5', null])(
    'rejects invalid rider ID %s',
    (id) => {
      expect(parseRvpShipmentPrintLabelRiderId(id)).toEqual({
        success: false,
        reason: 'invalid-response',
      });
    },
  );
  it('accepts a positive safe integer and exposes the batch ceiling', () => {
    expect(parseRvpShipmentPrintLabelRiderId(Number.MAX_SAFE_INTEGER)).toEqual({
      success: true,
      value: { value: Number.MAX_SAFE_INTEGER },
    });
    expect(RVP_SHIPMENT_PRINT_LABEL_MAX_LABELS).toBe(500);
  });
});
