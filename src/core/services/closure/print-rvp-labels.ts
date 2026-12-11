// src/core/services/closure/print-rvp-labels.ts
import type {
  FrontendLabelPrinter,
  NativeLabelFailure,
  NativeLabelPage,
} from '~/core/ports/frontend-label-printer';
import type { Result } from '~/core/models/common/result';
import { err, ok } from '~/core/models/common/result';
import type { RvpPickup } from '~/core/services/closure/enumerate-rvp-pickups';

export interface PrintBatch {
  readonly labels: readonly NativeLabelPage[];
  readonly html: string;
  readonly styles: readonly string[];
}

const batchFailure = (
  waybillNo: string,
  reason: string,
): NativeLabelFailure => ({ waybillNo, reason, code: 'invalid-surface' });

export const captureRvpLabels = async (
  document: Document,
  pickups: readonly RvpPickup[],
  printer: FrontendLabelPrinter,
): Promise<Result<PrintBatch, readonly NativeLabelFailure[]>> => {
  if (pickups.length === 0) {
    return err([batchFailure('', 'No RVP pickups were supplied.')]);
  }
  const seen = new Set<string>();
  const inputFailures: NativeLabelFailure[] = [];
  for (const pickup of pickups) {
    const key = pickup.waybillNo.trim().toUpperCase();
    if (seen.has(key)) {
      inputFailures.push(batchFailure(pickup.waybillNo, 'Duplicate pickup supplied.'));
    }
    seen.add(key);
  }
  if (inputFailures.length > 0) return err(inputFailures);

  const labels: NativeLabelPage[] = [];
  const failures: NativeLabelFailure[] = [];
  for (const pickup of pickups) {
    const result = await printer.capture(pickup, document);
    if (!result.success) {
      failures.push(result.error);
      continue;
    }
    labels.push(result.value);
  }
  if (failures.length > 0) {
    for (const label of labels) label.cleanup();
    return err(failures);
  }
  const styles = [...new Set(labels.flatMap((label) => label.styles))];
  return ok({
    labels,
    styles,
    html: labels.map((label) => label.html).join(''),
  });
};

/** @deprecated Use captureRvpLabels with the native frontend printer. */
export const fetchRvpLabels = captureRvpLabels;

