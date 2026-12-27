// src/ports/inventory/audit.ts
import type {
  AuditCheckResult,
  AuditOutcome,
  AuditRecordsPage,
  AuditReportTarget,
  AuditRunState,
} from '../../models/inventory/audit';

/** Timer scheduling contract for throttling and request timeouts. */
export interface AuditScheduler {
  readonly schedule: (callback: () => void, delayMs: number) => () => void;
}

/** Network operations required by the automated inventory audit workflow. */
export interface AuditApi {
  readonly checkAudit: (
    locationId: number,
    signal: AbortSignal,
  ) => Promise<AuditOutcome<AuditCheckResult>>;
  readonly fetchRecordsPage: (
    auditId: string,
    pageNo: number,
    totalCount: number,
    signal: AbortSignal,
  ) => Promise<AuditOutcome<AuditRecordsPage>>;
  readonly fetchReportEmbedUrl: (
    report: AuditReportTarget,
    locationId: number,
    signal: AbortSignal,
  ) => Promise<AuditOutcome<string>>;
  readonly fetchCardWaybills: (
    embedUrl: string,
    signal: AbortSignal,
  ) => Promise<AuditOutcome<readonly string[]>>;
  readonly scanWaybill: (waybillNo: string, signal: AbortSignal) => Promise<AuditOutcome<void>>;
}

/** Callback notified whenever the audit run state changes. */
export type AuditStateListener = (state: AuditRunState) => void;

/** Lifecycle controller managing automated waybill scanning for an active audit. */
export interface AuditController {
  readonly startForAudit: (auditId: string, locationId: number) => Promise<void>;
  readonly retryFailed: () => Promise<void>;
  readonly cancel: () => void;
  readonly getState: () => AuditRunState;
  readonly subscribe: (listener: AuditStateListener) => () => void;
}
