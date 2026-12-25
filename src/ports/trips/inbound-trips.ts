// src/ports/trips/inbound-trips.ts
import type {
  ConnectionListPage,
  InboundTripDispatchFailureCode,
  InboundTripDispatchOutcome,
  InboundTripDispatchResult,
  InboundTripRowTarget,
} from '../../models/trips/inbound-trips';

/** Console HTTP operations required for one-click inbound trip dispatch. */
export interface InboundTripsDispatchApi {
  readonly convertToOutbound: (
    tripCode: string,
    signal: AbortSignal,
  ) => Promise<InboundTripDispatchOutcome<void>>;
  readonly fetchPendingConnections: (
    tripCode: string,
    pageNo: number,
    signal: AbortSignal,
  ) => Promise<InboundTripDispatchOutcome<ConnectionListPage>>;
  readonly linkConnection: (
    tripCode: string,
    connectionCode: string,
    signal: AbortSignal,
  ) => Promise<InboundTripDispatchOutcome<void>>;
  readonly loadTrip: (
    tripCode: string,
    signal: AbortSignal,
  ) => Promise<InboundTripDispatchOutcome<void>>;
  readonly uploadBlackImage: (signal: AbortSignal) => Promise<InboundTripDispatchOutcome<string>>;
  readonly dispatchTrip: (
    tripCode: string,
    imageUrl: string,
    signal: AbortSignal,
  ) => Promise<InboundTripDispatchOutcome<void>>;
  readonly fetchOutboundTrlsId: (
    tripCode: string,
    startMs: number,
    endMs: number,
    signal: AbortSignal,
  ) => Promise<InboundTripDispatchOutcome<number>>;
}

export interface InboundTripsDispatchScheduler {
  readonly schedule: (callback: () => void, delayMs: number) => () => void;
}

export interface InboundTripsDispatchClock {
  readonly now: () => number;
}

export type InboundTripsDispatchExecute = (
  target: InboundTripRowTarget,
  signal: AbortSignal,
) => Promise<InboundTripDispatchOutcome<InboundTripDispatchResult>>;

export type InboundTripsDispatchOpenTab = (url: string) => boolean;

export type InboundTripsDispatchNotify = (reason: InboundTripDispatchFailureCode) => void;
