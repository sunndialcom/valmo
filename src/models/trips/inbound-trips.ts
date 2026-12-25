// src/models/trips/inbound-trips.ts
import { z } from 'zod';

const MILLISECONDS_THRESHOLD = 1e12;

export const ConnectionCodeSchema = z.string().trim().min(1).max(80);
export const TripCodeSchema = z.string().trim().min(1).max(80);

export const ConnectionListResponseSchema = z.object({
  currentPageNo: z.number().int().positive(),
  maxPage: z.number().int().nonnegative(),
  connectionDetails: z.array(
    z.object({
      connectionCode: ConnectionCodeSchema,
    }),
  ),
});

export type InboundTripRowTarget = Readonly<{
  tripCode: string;
}>;

export type ConnectionListPage = Readonly<{
  currentPageNo: number;
  maxPage: number;
  connectionCodes: readonly string[];
}>;

export type InboundTripDispatchResult = Readonly<{
  tripCode: string;
  trlsId: number;
  linkedConnectionCount: number;
  printUrl: string;
}>;

export type InboundTripDispatchFailureCode =
  | 'missing-row-data'
  | 'no-pending-connections'
  | 'unauthorized'
  | 'rate-limited'
  | 'timeout'
  | 'network'
  | 'invalid-response'
  | 'upload-failed'
  | 'popup-blocked'
  | 'route-disposed'
  | 'unexpected';

export type InboundTripDispatchFailure = Readonly<{
  success: false;
  reason: InboundTripDispatchFailureCode;
}>;

export type InboundTripDispatchOutcome<Value> =
  Readonly<{ success: true; value: Value }> | InboundTripDispatchFailure;

export function inboundTripDispatchFailure(
  reason: InboundTripDispatchFailureCode,
): InboundTripDispatchFailure {
  return { success: false, reason };
}

export function normalizeTimestampMs(timestamp: number): number {
  return timestamp < MILLISECONDS_THRESHOLD ? timestamp * 1000 : timestamp;
}

export function localDayBoundsMs(nowMs: number): Readonly<{ startMs: number; endMs: number }> {
  const start = new Date(nowMs);
  start.setHours(0, 0, 0, 0);
  const end = new Date(nowMs);
  end.setHours(23, 59, 59, 999);
  return { startMs: start.getTime(), endMs: end.getTime() };
}

export function buildTripSheetPrintUrl(origin: string, tripCode: string, trlsId: number): string {
  const url = new URL('/captain/print_information', origin);
  url.searchParams.set('tripCode', tripCode);
  url.searchParams.set('formtype', 'tripSheet');
  url.searchParams.set('trlsId', String(trlsId));
  return url.toString();
}
