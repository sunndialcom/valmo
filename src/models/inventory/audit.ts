// src/models/inventory/audit.ts
import { z } from 'zod';

export const AUDIT_LIST_ROUTE = '/captain/inventory/audit';
export const AUDIT_FORM_ROUTE_PREFIX = '/captain/inventory/form/audit/';
export const DEFAULT_SCAN_THROTTLE_MS = 50;
export const MAX_SCAN_RETRIES = 1;
export const AUDIT_REQUEST_TIMEOUT_MS = 15_000;
export const AUDIT_RECORDS_PAGE_SIZE = 50;
export const METABASE_ORIGIN = 'https://valmo-metabase.meeshogcp.in';

export const INVENTORY_WAYBILL_REPORT = {
  reportName: 'inventory-waybill',
  questionId: 1953,
} as const satisfies AuditReportTarget;

export const RTO_PENDING_REPORT = {
  reportName: 'rto-pending-rto-waybill',
  questionId: 2008,
} as const satisfies AuditReportTarget;

export const WaybillNoSchema = z.string().trim().min(1).max(64);
export const AuditIdSchema = z.string().trim().regex(/^\d+$/);
export const LocationIdSchema = z.number().int().positive();

export const AuditCheckResponseSchema = z.object({
  auditInProgressID: z.number().int().positive().nullable().optional(),
  userName: z.string().nullable().optional(),
  auditOn: z.boolean().optional().default(false),
});

export const AuditRecordsResponseSchema = z.object({
  scanList: z.array(
    z
      .object({
        waybillNo: z.string().optional(),
        waybill_no: z.string().optional(),
      })
      .passthrough(),
  ),
  pageSize: z.number().int().nonnegative().optional().default(AUDIT_RECORDS_PAGE_SIZE),
  pageNo: z.number().int().positive().optional().default(1),
  totalCount: z.number().int().nonnegative().optional().default(0),
});

export const EmbedUrlGenericResponseSchema = z.union([
  z.object({
    response: z.object({
      embedUrl: z.string().url(),
    }),
  }),
  z.object({
    embedUrl: z.string().url(),
  }),
]);

/** Extracts the embed URL string from either enveloped or flat embed-url-generic responses. */
export function unwrapEmbedUrl(parsed: z.output<typeof EmbedUrlGenericResponseSchema>): string {
  return 'response' in parsed ? parsed.response.embedUrl : parsed.embedUrl;
}

export const ScanWaybillResponseSchema = z
  .object({
    waybillNo: WaybillNoSchema,
  })
  .passthrough();

export type AuditReportTarget = Readonly<{
  reportName: 'inventory-waybill' | 'rto-pending-rto-waybill';
  questionId: 1953 | 2008;
}>;

export type AuditCheckResult = Readonly<{
  auditOn: boolean;
  auditInProgressId?: string;
  userName?: string;
}>;

export type AuditRecordsPage = Readonly<{
  waybills: readonly string[];
  pageNo: number;
  pageSize: number;
  totalCount: number;
}>;

export type AuditFailureCode =
  | 'missing-location-id'
  | 'unauthorized'
  | 'rate-limited'
  | 'timeout'
  | 'network'
  | 'invalid-response'
  | 'scan-failed'
  | 'route-disposed'
  | 'unexpected';

export type AuditFailure = Readonly<{
  success: false;
  reason: AuditFailureCode;
}>;

export type AuditOutcome<Value> = Readonly<{ success: true; value: Value }> | AuditFailure;

export type AuditRunState =
  | Readonly<{ status: 'idle' }>
  | Readonly<{ status: 'fetching-waybills'; auditId: string }>
  | Readonly<{
      status: 'scanning';
      auditId: string;
      total: number;
      scanned: number;
      failed: number;
    }>
  | Readonly<{
      status: 'ready';
      auditId: string;
      total: number;
      scanned: number;
      failedWaybills: readonly string[];
    }>
  | Readonly<{ status: 'empty'; auditId: string }>
  | Readonly<{ status: 'error'; auditId?: string; reason: AuditFailureCode }>;

const AUDIT_FORM_PATH_PATTERN = /^\/captain\/inventory\/form\/audit\/(\d+)\/?$/;
const AUDIT_CHECK_PATH_PATTERN = /\/api\/valmo-captain\/hub\/audit\/check\/(\d+)/;
const EMBED_TOKEN_PATTERN = /\/embed\/(?:question|dashboard)\/([^#?/]+)/;
const AUDIT_ID_LOCATION_PATTERN = /\bAUD-(\d+)-\d+\b/;

/** Creates an explicit typed failure result for the inventory audit workflow. */
export function auditFailure(reason: AuditFailureCode): AuditFailure {
  return { success: false, reason };
}

/** Checks whether the pathname is the Inventory Audit list route. */
export function isAuditListRoute(pathname: string): boolean {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  return normalized === AUDIT_LIST_ROUTE;
}

/** Extracts the numeric audit ID from `/captain/inventory/form/audit/<id>`. */
export function parseAuditIdFromPathname(pathname: string): string | undefined {
  const match = AUDIT_FORM_PATH_PATTERN.exec(pathname);
  return match ? match[1] : undefined;
}

/** Extracts a hub location ID from an audit check API URL. */
export function parseLocationIdFromCheckUrl(url: string): number | undefined {
  const match = AUDIT_CHECK_PATH_PATTERN.exec(url);
  if (!match) return undefined;
  return parsePositiveInt(match[1]);
}

/** Extracts a hub location ID from an `AUD-<locationId>-<ts>` display code. */
export function parseLocationIdFromAuditCode(text: string): number | undefined {
  const match = AUDIT_ID_LOCATION_PATTERN.exec(text);
  if (!match) return undefined;
  return parsePositiveInt(match[1]);
}

/** Extracts the Metabase embed token from an embed URL or raw token string. */
export function extractMetabaseEmbedToken(embedUrl: string): string | undefined {
  const trimmed = embedUrl.trim();
  const match = EMBED_TOKEN_PATTERN.exec(trimmed);
  const token = match ? match[1] : undefined;
  if (!token) return undefined;
  return token.length > 0 ? token : undefined;
}

/** Trims, deduplicates, and sorts waybills across Inventory and Pending RTO sources. */
export function mergeUniqueWaybills(
  inventory: readonly string[],
  rto: readonly string[],
): readonly string[] {
  const unique = new Set<string>();
  for (const raw of [...inventory, ...rto]) {
    const trimmed = raw.trim();
    if (trimmed.length > 0) unique.add(trimmed);
  }
  return [...unique].sort();
}

/** Extracts waybill strings from raw Metabase card query JSON payloads. */
export function extractWaybillsFromMetabasePayload(
  payload: unknown,
): readonly string[] | undefined {
  if (Array.isArray(payload)) {
    return extractWaybillsFromRowObjects(payload);
  }
  if (!isPlainRecord(payload)) return undefined;

  const dataField = payload['data'];
  if (Array.isArray(dataField)) {
    return extractWaybillsFromRowObjects(dataField);
  }

  const table = isPlainRecord(dataField) ? dataField : payload;
  const rows = table['rows'];
  if (!Array.isArray(rows)) return undefined;
  const cols = Array.isArray(table['cols']) ? table['cols'] : [];
  return extractWaybillsFromMatrix(cols, rows);
}

/**
 * Determines whether the close-audit confirmation modal must use "Submit Audit"
 * instead of "Discard Audit". Returns false only when zero inventory and zero
 * RTO waybills exist and nothing has been scanned manually.
 */
export function shouldUseSubmitAudit(state: AuditRunState, hasManualScans: boolean): boolean {
  if (hasManualScans) return true;
  switch (state.status) {
    case 'empty':
      return false;
    case 'fetching-waybills':
    case 'scanning':
    case 'ready':
    case 'error':
      return true;
    case 'idle':
      return false;
  }
}

function parsePositiveInt(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const parsed = Number.parseInt(raw, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function extractWaybillsFromRowObjects(rows: readonly unknown[]): readonly string[] {
  const waybills: string[] = [];
  for (const row of rows) {
    if (!isPlainRecord(row)) continue;
    const raw = row['waybill_no'] ?? row['waybillNo'];
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      if (trimmed.length > 0) waybills.push(trimmed);
    }
  }
  return waybills;
}

function extractWaybillsFromMatrix(
  cols: readonly unknown[],
  rows: readonly unknown[],
): readonly string[] {
  const waybillIndex = findWaybillColumnIndex(cols);
  if (waybillIndex === -1) return [];
  const waybills: string[] = [];
  for (const row of rows) {
    if (!Array.isArray(row)) continue;
    const cell: unknown = row[waybillIndex];
    if (typeof cell === 'string') {
      const trimmed = cell.trim();
      if (trimmed.length > 0) waybills.push(trimmed);
    }
  }
  return waybills;
}

function findWaybillColumnIndex(cols: readonly unknown[]): number {
  for (let index = 0; index < cols.length; index += 1) {
    const col = cols[index];
    const name = isPlainRecord(col) ? col['name'] : col;
    if (name === 'waybill_no' || name === 'waybillNo') return index;
  }
  return -1;
}
