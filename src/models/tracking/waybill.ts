// src/models/tracking/waybill.ts
import { z } from 'zod';

export const WAYBILL_PATTERN = /^VL\d{13}$/i;

export const WaybillNoSchema = z
  .string()
  .trim()
  .regex(WAYBILL_PATTERN)
  .transform((val) => val.toUpperCase());

export type WaybillNo = Readonly<{ value: string }>;

export type TrackingEventView = Readonly<{
  eventTimeMs: number;
  dateLabel: string;
  timeLabel: string;
  eventType: string;
  location: string;
  userName: string;
  details: Readonly<Record<string, unknown>>;
}>;

export type ConsignmentEntry = Readonly<{
  label: string;
  value: string;
}>;

export type ConsignmentSection = Readonly<{
  title: string;
  entries: readonly ConsignmentEntry[];
}>;

export type WaybillHistory = Readonly<{
  waybill: WaybillNo;
  events: readonly TrackingEventView[];
  sections: readonly ConsignmentSection[];
}>;

export type WaybillHistoryFailureCode =
  | 'invalid-waybill'
  | 'cancelled'
  | 'unauthorized'
  | 'not-found'
  | 'rate-limited'
  | 'timeout'
  | 'unavailable'
  | 'invalid-response';

export type WaybillHistoryFailure = Readonly<{
  success: false;
  reason: WaybillHistoryFailureCode;
}>;

export type WaybillHistoryResult<Value> =
  Readonly<{ success: true; value: Value }> | WaybillHistoryFailure;

export const WaybillBridgeOpenMessageSchema = z.object({
  type: z.literal('valmo:open-waybill-tracking'),
  requestId: z.string().trim().min(1).max(128),
  waybillNo: WaybillNoSchema,
});

export type WaybillBridgeOpenMessage = Readonly<z.output<typeof WaybillBridgeOpenMessageSchema>>;

export const WaybillBridgeFocusReturnMessageSchema = z.object({
  type: z.literal('valmo:waybill-tracking-closed'),
  requestId: z.string().trim().min(1).max(128),
});

export type WaybillBridgeFocusReturnMessage = Readonly<
  z.output<typeof WaybillBridgeFocusReturnMessageSchema>
>;

export function waybillHistoryFailure(reason: WaybillHistoryFailureCode): WaybillHistoryFailure {
  return { success: false, reason };
}

function hasControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

export function parseWaybillNo(input: unknown): WaybillHistoryResult<WaybillNo> {
  if (typeof input !== 'string' || hasControlCharacter(input)) {
    return waybillHistoryFailure('invalid-waybill');
  }
  const parsed = WaybillNoSchema.safeParse(input);
  return parsed.success
    ? { success: true, value: { value: parsed.data } }
    : waybillHistoryFailure('invalid-waybill');
}
