// src/core/services/closure/classify-rvp.ts
import type { ClosureConsignment } from '~/core/models/closure';

const RETURN_MARKERS = new Set(['RVP', 'RETURN', 'RTO', 'RTS']);
const WAYBILL_PATTERN = /^VLR[A-Z0-9]+$/i;

export type RvpRejectionReason =
  | 'missing-waybill'
  | 'malformed-waybill'
  | 'forward-delivery';

export interface RvpClassification {
  readonly eligible: boolean;
  readonly normalizedWaybill: string;
  readonly returnType?: string;
  readonly reason?: RvpRejectionReason;
}

export const classifyRvpRecord = (
  consignment: Pick<ClosureConsignment, 'waybillNo' | 'returnType'>,
): RvpClassification => {
  const normalizedWaybill = consignment.waybillNo?.trim().toUpperCase() ?? '';
  const returnType = consignment.returnType?.trim().toUpperCase() || undefined;
  if (!normalizedWaybill) {
    return { eligible: false, normalizedWaybill, returnType, reason: 'missing-waybill' };
  }
  if (RETURN_MARKERS.has(returnType ?? '') || WAYBILL_PATTERN.test(normalizedWaybill)) {
    return { eligible: true, normalizedWaybill, returnType };
  }
  return { eligible: false, normalizedWaybill, returnType, reason: 'forward-delivery' };
};

export function classifyRvp(
  consignments: readonly ClosureConsignment[],
): readonly ClosureConsignment[];
export function classifyRvp(
  consignment: Pick<ClosureConsignment, 'waybillNo' | 'returnType'>,
): RvpClassification;
export function classifyRvp(
  input: readonly ClosureConsignment[]
    | Pick<ClosureConsignment, 'waybillNo' | 'returnType'>,
): readonly ClosureConsignment[] | RvpClassification {
  if (Array.isArray(input)) {
    const consignments = input as readonly ClosureConsignment[];
    const seen = new Set<string>();
    return consignments.filter((consignment) => {
      const result = classifyRvpRecord(consignment);
      if (!result.eligible || seen.has(result.normalizedWaybill)) return false;
      seen.add(result.normalizedWaybill);
      return true;
    });
  }
  const consignment = input as Pick<ClosureConsignment, 'waybillNo' | 'returnType'>;
  return classifyRvpRecord(consignment);
}

