// src/models/pod/drs-closure.ts
import { z } from 'zod';

export const RVP_SHIPMENT_PRINT_LABEL_MAX_LABELS = 500;
export const RvpShipmentPrintLabelRiderIdSchema = z
  .number()
  .int()
  .positive()
  .max(Number.MAX_SAFE_INTEGER);
export const RvpShipmentPrintLabelAwbSchema = z
  .string()
  .trim()
  .regex(/^[a-z\d-]{1,80}$/i);
export const RvpShipmentPrintLabelFieldSchema = z.string().trim().min(1).max(120);
export const RvpShipmentPrintLabelLabelSchema = z.object({
  waybillNo: RvpShipmentPrintLabelAwbSchema,
  orderId: RvpShipmentPrintLabelFieldSchema.optional(),
  returnCode: RvpShipmentPrintLabelFieldSchema.optional(),
  packetId: RvpShipmentPrintLabelFieldSchema.optional(),
  sellerName: RvpShipmentPrintLabelFieldSchema,
  shipperAddress: z.string().trim().min(1).max(1000),
});

/** Selected toolbar option before directory resolution. */
export type RvpShipmentPrintLabelSelection = Readonly<
  { kind: 'id'; id: number } | { kind: 'name'; name: string }
>;
export type RvpShipmentPrintLabelRiderId = Readonly<{ value: number }>;
export type RvpShipmentPrintLabelShipment = Readonly<{ waybillNo: string; packetId?: string }>;
export type RvpShipmentPrintLabelData = Readonly<z.input<typeof RvpShipmentPrintLabelLabelSchema>>;
export type RvpShipmentPrintLabelPrepared = Readonly<{ html: string; count: number }>;
export type RvpShipmentPrintLabelFailureCode =
  | 'missing-selection'
  | 'ambiguous-selection'
  | 'stale-selection'
  | 'unauthorized'
  | 'rate-limited'
  | 'timeout'
  | 'network'
  | 'invalid-response'
  | 'empty-batch'
  | 'batch-too-large'
  | 'identity-conflict'
  | 'metadata-unavailable'
  | 'render-failed'
  | 'print-unavailable'
  | 'print-frame-unavailable'
  | 'print-styles-unavailable'
  | 'print-layout-overflow'
  | 'print-unconfirmed'
  | 'unexpected'
  | 'route-disposed';
export type RvpShipmentPrintLabelFailure = Readonly<{
  success: false;
  reason: RvpShipmentPrintLabelFailureCode;
}>;
export type RvpShipmentPrintLabelResult<Value> =
  Readonly<{ success: true; value: Value }> | RvpShipmentPrintLabelFailure;

export function rvpShipmentPrintLabelFailure(
  reason: RvpShipmentPrintLabelFailureCode,
): RvpShipmentPrintLabelFailure {
  return { success: false, reason };
}

export function parseRvpShipmentPrintLabelRiderId(
  input: unknown,
): RvpShipmentPrintLabelResult<RvpShipmentPrintLabelRiderId> {
  const id = RvpShipmentPrintLabelRiderIdSchema.safeParse(input);
  return id.success
    ? { success: true, value: { value: id.data } }
    : rvpShipmentPrintLabelFailure('invalid-response');
}
