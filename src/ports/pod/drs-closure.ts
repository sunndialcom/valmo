import type {
  RvpShipmentPrintLabelData,
  RvpShipmentPrintLabelFailureCode,
  RvpShipmentPrintLabelPrepared,
  RvpShipmentPrintLabelResult,
  RvpShipmentPrintLabelRiderId,
  RvpShipmentPrintLabelSelection,
  RvpShipmentPrintLabelShipment,
} from '../../models/pod/drs-closure';

/** Read-only Console operations used by the batch service. */
export interface RvpShipmentPrintLabelReads {
  readonly resolve: (
    selection: RvpShipmentPrintLabelSelection,
    signal: AbortSignal,
  ) => Promise<RvpShipmentPrintLabelResult<RvpShipmentPrintLabelRiderId>>;
  readonly shipments: (
    rider: RvpShipmentPrintLabelRiderId,
    signal: AbortSignal,
  ) => Promise<RvpShipmentPrintLabelResult<readonly RvpShipmentPrintLabelShipment[]>>;
  readonly metadata: (
    shipment: RvpShipmentPrintLabelShipment,
    signal: AbortSignal,
  ) => Promise<RvpShipmentPrintLabelResult<RvpShipmentPrintLabelData>>;
}

/** Injectable deadline and UI scheduling. */
export interface RvpShipmentPrintLabelScheduler {
  readonly schedule: (callback: () => void, delayMs: number) => () => void;
}

export type RvpShipmentPrintLabelRender = (
  labels: readonly RvpShipmentPrintLabelData[],
) => { readonly success: true; readonly html: string } | { readonly success: false };
export type RvpShipmentPrintLabelPrepare = (
  selection: RvpShipmentPrintLabelSelection,
  signal: AbortSignal,
  isCurrent: () => boolean,
) => Promise<RvpShipmentPrintLabelResult<RvpShipmentPrintLabelPrepared>>;
export type RvpShipmentPrintLabelPrint = (
  prepared: RvpShipmentPrintLabelPrepared,
  signal: AbortSignal,
  isCurrent: () => boolean,
) => Promise<RvpShipmentPrintLabelResult<'handed-off'>>;
export type RvpShipmentPrintLabelNotify = (reason: RvpShipmentPrintLabelFailureCode) => void;
