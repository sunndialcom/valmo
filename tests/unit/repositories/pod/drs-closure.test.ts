import { describe, expect, it, vi } from 'vitest';
import {
  createRvpShipmentPrintLabelReads,
  VALMO_CONSOLE_ORIGIN,
} from '../../../../src/repositories/pod/drs-closure';
import type { RvpShipmentPrintLabelReads } from '../../../../src/ports/pod/drs-closure';

function fixture(): {
  fetch: ReturnType<typeof vi.fn<typeof fetch>>;
  reads: RvpShipmentPrintLabelReads;
  signal: AbortSignal;
} {
  const fetch = vi.fn<typeof globalThis.fetch>();
  const reads = createRvpShipmentPrintLabelReads({
    origin: VALMO_CONSOLE_ORIGIN,
    fetch,
    scheduler: { schedule: () => () => undefined },
  });
  return { fetch, reads, signal: new AbortController().signal };
}

describe('RvpShipmentPrintLabel repository', () => {
  it('uses only the three GETs and retains first-seen order', async () => {
    const { fetch, reads, signal } = fixture();
    fetch
      .mockResolvedValueOnce(Response.json({ userDetails: [{ id: 42, name: 'Test Executive' }] }))
      .mockResolvedValueOnce(
        Response.json({
          rvpConsignments: [{ waybillNumber: 'awb-1' }],
          rvpMissedConsignmentList: [
            { waybillNo: 'AWB-1', packetNumber: 'PK-1' },
            { waybillNo: 'AWB-2' },
          ],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          waybillNo: 'AWB-1',
          parentOrderId: 'ORDER',
          packetId: null,
          sellerName: 'Seller',
          shipperAddress: 'Address',
        }),
      );
    const rider = await reads.resolve({ kind: 'name', name: ' test   executive ' }, signal);
    const shipments = await reads.shipments({ value: 42 }, signal);
    const metadata = await reads.metadata({ waybillNo: 'AWB-1', packetId: 'PK-1' }, signal);
    expect(rider).toEqual({ success: true, value: { value: 42 } });
    expect(shipments).toEqual({
      success: true,
      value: [{ waybillNo: 'AWB-1', packetId: 'PK-1' }, { waybillNo: 'AWB-2' }],
    });
    expect(metadata).toMatchObject({
      success: true,
      value: { orderId: 'ORDER', packetId: 'PK-1' },
    });
    expect(fetch.mock.calls.map(([url]) => String(url))).toEqual([
      `${VALMO_CONSOLE_ORIGIN}/api/valmo-captain/fefmlm/riders?source=drsClosure`,
      `${VALMO_CONSOLE_ORIGIN}/api/valmo-captain/lm/v1/closure/user/42`,
      `${VALMO_CONSOLE_ORIGIN}/api/valmo-captain/lm/pickup/manage/waybill/AWB-1/print`,
    ]);
    for (const [, options] of fetch.mock.calls)
      expect(options).toMatchObject({ method: 'GET', credentials: 'include', redirect: 'manual' });
  });
  it('resolves a verified ID without fetching and rejects duplicate names', async () => {
    const { fetch, reads, signal } = fixture();
    fetch.mockResolvedValue(
      Response.json({
        userDetails: [
          { id: 1, name: 'FE' },
          { id: 2, name: ' fe ' },
        ],
      }),
    );
    expect(await reads.resolve({ kind: 'id', id: 1 }, signal)).toEqual({
      success: true,
      value: { value: 1 },
    });
    expect(fetch).not.toHaveBeenCalled();
    expect(await reads.resolve({ kind: 'name', name: 'fe' }, signal)).toEqual({
      success: false,
      reason: 'ambiguous-selection',
    });
  });
  it.each([
    [401, 'unauthorized'],
    [403, 'unauthorized'],
    [302, 'unauthorized'],
    [429, 'rate-limited'],
    [503, 'network'],
  ])('classifies HTTP %s', async (status, reason) => {
    const { fetch, reads, signal } = fixture();
    fetch.mockResolvedValue(new Response(null, { status }));
    expect(await reads.shipments({ value: 42 }, signal)).toEqual({ success: false, reason });
  });
  it('rejects two AWBs assigned to one packet', async () => {
    const { fetch, reads, signal } = fixture();
    fetch.mockResolvedValue(
      Response.json({
        rvpConsignments: [{ waybillNumber: 'A-1', packetNumber: 'PK' }],
        rvpMissedConsignmentList: [{ waybillNo: 'A-2', packetNumber: 'pk' }],
      }),
    );
    expect(await reads.shipments({ value: 42 }, signal)).toEqual({
      success: false,
      reason: 'identity-conflict',
    });
  });
  it('rejects mismatched metadata', async () => {
    const { fetch, reads, signal } = fixture();
    fetch.mockResolvedValue(
      Response.json({ waybillNo: 'OTHER', sellerName: 'Seller', shipperAddress: 'Address' }),
    );
    expect(await reads.metadata({ waybillNo: 'AWB' }, signal)).toEqual({
      success: false,
      reason: 'identity-conflict',
    });
  });
  it('rejects non-JSON and missing RVP arrays', async () => {
    const { fetch, reads, signal } = fixture();
    fetch
      .mockResolvedValueOnce(new Response('not JSON'))
      .mockResolvedValueOnce(Response.json({ rvpConsignments: [] }));
    for (let index = 0; index < 2; index += 1)
      expect(await reads.shipments({ value: 42 }, signal)).toEqual({
        success: false,
        reason: 'invalid-response',
      });
  });
  it('times out a request without altering the job signal', async () => {
    const { signal } = fixture();
    const fetch = vi.fn<typeof globalThis.fetch>(async (_url, options) => {
      if (options?.signal?.aborted) throw new DOMException('aborted', 'AbortError');
      return Response.json({});
    });
    const reads = createRvpShipmentPrintLabelReads({
      origin: VALMO_CONSOLE_ORIGIN,
      fetch,
      scheduler: {
        schedule: (callback) => {
          callback();
          return () => undefined;
        },
      },
    });
    expect(await reads.shipments({ value: 42 }, signal)).toEqual({
      success: false,
      reason: 'timeout',
    });
    expect(signal.aborted).toBe(false);
  });
});
