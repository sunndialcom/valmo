import { describe, expect, it, vi } from 'vitest';
import { createInboundTripsDispatch } from '../../../../src/services/trips/inbound-trips';
import type {
  InboundTripsDispatchApi,
  InboundTripsDispatchScheduler,
} from '../../../../src/ports/trips/inbound-trips';

const scheduler: InboundTripsDispatchScheduler = {
  schedule: (callback, delayMs) => {
    const timer = setTimeout(callback, delayMs);
    return () => clearTimeout(timer);
  },
};

describe('inbound-trips service', () => {
  const nowMs = new Date(2026, 11, 25, 12, 0, 0).getTime();

  it('converts trip, links all paginated pending connections, loads, uploads, dispatches, and returns printUrl', async () => {
    const order: string[] = [];
    const api: InboundTripsDispatchApi = {
      convertToOutbound: vi.fn<InboundTripsDispatchApi['convertToOutbound']>(async () => {
        order.push('convert');
        return { success: true, value: undefined };
      }),
      fetchPendingConnections: vi.fn<InboundTripsDispatchApi['fetchPendingConnections']>(
        async (_tripCode, pageNo) => {
          order.push(`connections:p${pageNo}`);
          if (pageNo === 1) {
            return {
              success: true,
              value: { currentPageNo: 1, maxPage: 2, connectionCodes: ['C-1', 'C-2'] },
            };
          }
          return {
            success: true,
            value: { currentPageNo: 2, maxPage: 2, connectionCodes: ['C-3'] },
          };
        },
      ),
      linkConnection: vi.fn<InboundTripsDispatchApi['linkConnection']>(async (_tripCode, code) => {
        order.push(`link:${code}`);
        return { success: true, value: undefined };
      }),
      loadTrip: vi.fn<InboundTripsDispatchApi['loadTrip']>(async () => {
        order.push('load');
        return { success: true, value: undefined };
      }),
      uploadBlackImage: vi.fn<InboundTripsDispatchApi['uploadBlackImage']>(async () => {
        order.push('upload');
        return { success: true, value: 'https://storage.googleapis.com/dispatch.png' };
      }),
      dispatchTrip: vi.fn<InboundTripsDispatchApi['dispatchTrip']>(async () => {
        order.push('dispatch');
        return { success: true, value: undefined };
      }),
      fetchOutboundTrlsId: vi.fn<InboundTripsDispatchApi['fetchOutboundTrlsId']>(async () => {
        order.push('outbound');
        return { success: true, value: 27804463 };
      }),
    };

    const execute = createInboundTripsDispatch({
      origin: 'https://console.valmo.in',
      api,
      clock: { now: () => nowMs },
      scheduler,
    });

    const result = await execute({ tripCode: 'TR-36890136-7214' }, new AbortController().signal);

    expect(order).toEqual([
      'convert',
      'connections:p1',
      'connections:p2',
      'link:C-1',
      'link:C-2',
      'link:C-3',
      'load',
      'upload',
      'dispatch',
      'outbound',
    ]);
    expect(result).toEqual({
      success: true,
      value: {
        tripCode: 'TR-36890136-7214',
        trlsId: 27804463,
        linkedConnectionCount: 3,
        printUrl:
          'https://console.valmo.in/captain/print_information?tripCode=TR-36890136-7214&formtype=tripSheet&trlsId=27804463',
      },
    });
  });

  it('fails with no-pending-connections when connection-list returns empty', async () => {
    const linkConnection = vi.fn<InboundTripsDispatchApi['linkConnection']>();
    const api: InboundTripsDispatchApi = {
      convertToOutbound: vi.fn<InboundTripsDispatchApi['convertToOutbound']>(async () => ({
        success: true,
        value: undefined,
      })),
      fetchPendingConnections: vi.fn<InboundTripsDispatchApi['fetchPendingConnections']>(
        async () => ({
          success: true,
          value: { currentPageNo: 1, maxPage: 0, connectionCodes: [] },
        }),
      ),
      linkConnection,
      loadTrip: vi.fn(),
      uploadBlackImage: vi.fn(),
      dispatchTrip: vi.fn(),
      fetchOutboundTrlsId: vi.fn(),
    };

    const execute = createInboundTripsDispatch({
      origin: 'https://console.valmo.in',
      api,
      clock: { now: () => nowMs },
      scheduler,
    });

    const result = await execute({ tripCode: 'TR-1' }, new AbortController().signal);
    expect(result).toEqual({ success: false, reason: 'no-pending-connections' });
    expect(linkConnection).not.toHaveBeenCalled();
  });

  it('returns route-disposed when aborted externally', async () => {
    const controller = new AbortController();
    controller.abort();
    const api: InboundTripsDispatchApi = {
      convertToOutbound: vi.fn(),
      fetchPendingConnections: vi.fn(),
      linkConnection: vi.fn(),
      loadTrip: vi.fn(),
      uploadBlackImage: vi.fn(),
      dispatchTrip: vi.fn(),
      fetchOutboundTrlsId: vi.fn(),
    };

    const execute = createInboundTripsDispatch({
      origin: 'https://console.valmo.in',
      api,
      clock: { now: () => nowMs },
      scheduler,
    });

    const result = await execute({ tripCode: 'TR-1' }, controller.signal);
    expect(result).toEqual({ success: false, reason: 'route-disposed' });
  });
});
