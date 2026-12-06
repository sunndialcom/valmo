// src/core/ports/frontend-label-printer.ts
import type { RvpPickup } from '~/core/services/closure/enumerate-rvp-pickups';

export interface NativeLabelPage {
  readonly waybillNo: string;
  readonly html: string;
  readonly styles: readonly string[];
  readonly cleanup: () => void;
}

export type NativeLabelFailureCode =
  | 'native-action-missing'
  | 'capture-timeout'
  | 'wrong-waybill'
  | 'invalid-surface'
  | 'capture-unsupported';

export interface NativeLabelFailure {
  readonly waybillNo: string;
  readonly reason: string;
  readonly code?: NativeLabelFailureCode;
}

export interface FrontendLabelPrinter {
  capture(
    pickup: RvpPickup,
    document: Document,
  ): Promise<
    | { readonly success: true; readonly value: NativeLabelPage }
    | { readonly success: false; readonly error: NativeLabelFailure }
  >;
}
