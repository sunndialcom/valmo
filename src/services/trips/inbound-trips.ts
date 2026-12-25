// src/services/trips/inbound-trips.ts
import {
  buildTripSheetPrintUrl,
  inboundTripDispatchFailure as fail,
  localDayBoundsMs,
  type InboundTripDispatchOutcome,
  type InboundTripDispatchResult,
  type InboundTripRowTarget,
} from '../../models/trips/inbound-trips';
import type {
  InboundTripsDispatchApi,
  InboundTripsDispatchClock,
  InboundTripsDispatchExecute,
  InboundTripsDispatchScheduler,
} from '../../ports/trips/inbound-trips';

const DISPATCH_TIMEOUT_MS = 90_000;

export interface InboundTripsDispatchServiceOptions {
  readonly origin: string;
  readonly api: InboundTripsDispatchApi;
  readonly clock: InboundTripsDispatchClock;
  readonly scheduler: InboundTripsDispatchScheduler;
}

/** Orchestrates inbound conversion, linking all pending connections, load, upload, dispatch, and print URL lookup. */
export function createInboundTripsDispatch(
  options: InboundTripsDispatchServiceOptions,
): InboundTripsDispatchExecute {
  return async (target, signal) => {
    const job = new AbortController();
    let cancelTimer = (): void => undefined;
    let cancelListener = (): void => undefined;

    const stop = new Promise<InboundTripDispatchOutcome<InboundTripDispatchResult>>((resolve) => {
      const abort = (): void => {
        resolve(fail('route-disposed'));
        job.abort();
      };
      signal.addEventListener('abort', abort, { once: true });
      cancelListener = () => signal.removeEventListener('abort', abort);
      cancelTimer = options.scheduler.schedule(() => {
        resolve(fail('timeout'));
        job.abort();
      }, DISPATCH_TIMEOUT_MS);
      if (signal.aborted) abort();
    });

    try {
      return await Promise.race([stop, executeSequence(options, target, job.signal)]);
    } catch {
      return fail('unexpected');
    } finally {
      job.abort();
      cancelTimer();
      cancelListener();
    }
  };
}

async function executeSequence(
  { origin, api, clock }: InboundTripsDispatchServiceOptions,
  target: InboundTripRowTarget,
  signal: AbortSignal,
): Promise<InboundTripDispatchOutcome<InboundTripDispatchResult>> {
  const { tripCode } = target;
  if (signal.aborted) return fail('route-disposed');

  const converted = await api.convertToOutbound(tripCode, signal);
  if (!converted.success) return converted;
  if (signal.aborted) return fail('route-disposed');

  const connections = await collectAllPendingConnections(api, tripCode, signal);
  if (!connections.success) return connections;
  if (connections.value.length === 0) return fail('no-pending-connections');

  for (const connectionCode of connections.value) {
    if (signal.aborted) return fail('route-disposed');
    const linked = await api.linkConnection(tripCode, connectionCode, signal);
    if (!linked.success) return linked;
  }

  if (signal.aborted) return fail('route-disposed');
  const loaded = await api.loadTrip(tripCode, signal);
  if (!loaded.success) return loaded;

  if (signal.aborted) return fail('route-disposed');
  const uploaded = await api.uploadBlackImage(signal);
  if (!uploaded.success) return uploaded;

  if (signal.aborted) return fail('route-disposed');
  const dispatched = await api.dispatchTrip(tripCode, uploaded.value, signal);
  if (!dispatched.success) return dispatched;

  if (signal.aborted) return fail('route-disposed');
  const { startMs, endMs } = localDayBoundsMs(clock.now());
  const trlsId = await api.fetchOutboundTrlsId(tripCode, startMs, endMs, signal);
  if (!trlsId.success) return trlsId;

  return {
    success: true,
    value: {
      tripCode,
      trlsId: trlsId.value,
      linkedConnectionCount: connections.value.length,
      printUrl: buildTripSheetPrintUrl(origin, tripCode, trlsId.value),
    },
  };
}

async function collectAllPendingConnections(
  api: InboundTripsDispatchApi,
  tripCode: string,
  signal: AbortSignal,
): Promise<InboundTripDispatchOutcome<readonly string[]>> {
  const seen = new Set<string>();
  let pageNo = 1;
  let maxPage = 1;

  while (pageNo <= maxPage) {
    if (signal.aborted) return fail('route-disposed');
    const page = await api.fetchPendingConnections(tripCode, pageNo, signal);
    if (!page.success) return page;
    for (const code of page.value.connectionCodes) {
      seen.add(code);
    }
    maxPage = page.value.maxPage;
    pageNo += 1;
  }

  return { success: true, value: [...seen] };
}
