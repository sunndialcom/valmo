import { describe, expect, it } from 'vitest';
import {
  ConnectionListResponseSchema,
  buildTripSheetPrintUrl,
  localDayBoundsMs,
  normalizeTimestampMs,
} from '../../../../src/models/trips/inbound-trips';

describe('inbound-trips model', () => {
  it('parses connection-list responses', () => {
    const parsed = ConnectionListResponseSchema.safeParse({
      currentPageNo: 1,
      maxPage: 2,
      connectionDetails: [{ connectionCode: '840985470' }, { connectionCode: '154108943' }],
    });
    expect(parsed.success).toBe(true);
  });

  it('normalizes seconds vs milliseconds and computes local day bounds', () => {
    const nowMs = new Date(2026, 11, 25, 12, 0, 0).getTime();
    expect(normalizeTimestampMs(1797964217)).toBe(1797964217000);
    expect(normalizeTimestampMs(nowMs)).toBe(nowMs);

    const bounds = localDayBoundsMs(nowMs);
    expect(new Date(bounds.startMs).getHours()).toBe(0);
    expect(new Date(bounds.endMs).getHours()).toBe(23);
  });

  it('builds the tripSheet print URL with encoded query params', () => {
    expect(buildTripSheetPrintUrl('https://console.valmo.in', 'TR-36890136-7214', 27804463)).toBe(
      'https://console.valmo.in/captain/print_information?tripCode=TR-36890136-7214&formtype=tripSheet&trlsId=27804463',
    );
  });
});
