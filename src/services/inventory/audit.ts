// src/services/inventory/audit.ts
import {
  DEFAULT_SCAN_THROTTLE_MS,
  INVENTORY_WAYBILL_REPORT,
  MAX_SCAN_RETRIES,
  RTO_PENDING_REPORT,
  mergeUniqueWaybills,
  type AuditFailureCode,
  type AuditOutcome,
  type AuditReportTarget,
  type AuditRunState,
} from '../../models/inventory/audit';
import type {
  AuditApi,
  AuditController,
  AuditScheduler,
  AuditStateListener,
} from '../../ports/inventory/audit';

const MAX_RECORD_PAGES = 100;

export interface AuditControllerOptions {
  readonly api: AuditApi;
  readonly scheduler: AuditScheduler;
  readonly throttleMs?: number;
  readonly maxRetries?: number;
}

/**
 * Orchestrates automated waybill scanning for an active hub audit.
 * Fetches Inventory and Pending RTO waybills in parallel, skips already-scanned
 * records, scans remaining waybills sequentially with throttling, and never
 * closes the audit automatically.
 */
export function createAuditController(options: AuditControllerOptions): AuditController {
  const throttleMs = options.throttleMs ?? DEFAULT_SCAN_THROTTLE_MS;
  const maxRetries = options.maxRetries ?? MAX_SCAN_RETRIES;
  const listeners = new Set<AuditStateListener>();

  let state: AuditRunState = { status: 'idle' };
  let generation = 0;
  let activeAbort: AbortController | undefined;
  let lastAuditId: string | undefined;
  let lastLocationId: number | undefined;
  let lastTotal = 0;

  const setState = (next: AuditRunState): void => {
    state = next;
    for (const listener of listeners) {
      listener(state);
    }
  };

  const cancel = (): void => {
    generation += 1;
    activeAbort?.abort();
    activeAbort = undefined;
    lastAuditId = undefined;
    lastLocationId = undefined;
    lastTotal = 0;
    setState({ status: 'idle' });
  };

  const startForAudit = async (auditId: string, locationId: number): Promise<void> => {
    generation += 1;
    const currentGen = generation;
    activeAbort?.abort();
    const controller = new AbortController();
    activeAbort = controller;
    lastAuditId = auditId;
    lastLocationId = locationId;

    setState({ status: 'fetching-waybills', auditId });

    const [inventoryRes, rtoRes, existingRes] = await Promise.all([
      fetchReportWaybills(options.api, INVENTORY_WAYBILL_REPORT, locationId, controller.signal),
      fetchReportWaybills(options.api, RTO_PENDING_REPORT, locationId, controller.signal),
      fetchAllAlreadyScanned(options.api, auditId, controller.signal),
    ]);

    if (currentGen !== generation || controller.signal.aborted) return;

    const firstFailure = firstError(inventoryRes, rtoRes, existingRes);
    if (firstFailure) {
      if (firstFailure === 'route-disposed') return;
      setState({ status: 'error', auditId, reason: firstFailure });
      return;
    }

    if (!inventoryRes.success || !rtoRes.success || !existingRes.success) return;

    const allWaybills = mergeUniqueWaybills(inventoryRes.value, rtoRes.value);
    lastTotal = allWaybills.length;
    if (allWaybills.length === 0) {
      setState({ status: 'empty', auditId });
      return;
    }

    const scannedSet = new Set(existingRes.value);
    const pending = allWaybills.filter((waybill) => !scannedSet.has(waybill));
    const alreadyScannedCount = allWaybills.length - pending.length;

    await runScanBatch({
      api: options.api,
      scheduler: options.scheduler,
      auditId,
      pending,
      total: allWaybills.length,
      initialScanned: alreadyScannedCount,
      throttleMs,
      maxRetries,
      signal: controller.signal,
      isCurrent: () => currentGen === generation && !controller.signal.aborted,
      onUpdate: setState,
    });
  };

  const retryFailed = async (): Promise<void> => {
    if (state.status !== 'ready' || state.failedWaybills.length === 0) {
      if (lastAuditId !== undefined && lastLocationId !== undefined) {
        await startForAudit(lastAuditId, lastLocationId);
      }
      return;
    }

    const auditId = state.auditId;
    const total = lastTotal || state.total;
    const initialScanned = state.scanned;
    const pending = [...state.failedWaybills];

    generation += 1;
    const currentGen = generation;
    activeAbort?.abort();
    const controller = new AbortController();
    activeAbort = controller;

    await runScanBatch({
      api: options.api,
      scheduler: options.scheduler,
      auditId,
      pending,
      total,
      initialScanned,
      throttleMs,
      maxRetries,
      signal: controller.signal,
      isCurrent: () => currentGen === generation && !controller.signal.aborted,
      onUpdate: setState,
    });
  };

  return {
    startForAudit,
    retryFailed,
    cancel,
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      listener(state);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

interface ScanBatchParams {
  readonly api: AuditApi;
  readonly scheduler: AuditScheduler;
  readonly auditId: string;
  readonly pending: readonly string[];
  readonly total: number;
  readonly initialScanned: number;
  readonly throttleMs: number;
  readonly maxRetries: number;
  readonly signal: AbortSignal;
  readonly isCurrent: () => boolean;
  readonly onUpdate: (next: AuditRunState) => void;
}

async function runScanBatch(params: ScanBatchParams): Promise<void> {
  let scanned = params.initialScanned;
  const failedWaybills: string[] = [];

  params.onUpdate({
    status: 'scanning',
    auditId: params.auditId,
    total: params.total,
    scanned,
    failed: 0,
  });

  for (let index = 0; index < params.pending.length; index += 1) {
    if (!params.isCurrent()) return;
    const waybill = params.pending[index];
    if (!waybill) continue;

    const outcome = await scanWithRetry(params.api, waybill, params.maxRetries, params.signal);
    if (!params.isCurrent()) return;

    if (outcome.success) {
      scanned += 1;
    } else if (outcome.reason === 'route-disposed') {
      return;
    } else {
      failedWaybills.push(waybill);
    }

    params.onUpdate({
      status: 'scanning',
      auditId: params.auditId,
      total: params.total,
      scanned,
      failed: failedWaybills.length,
    });

    const isLast = index === params.pending.length - 1;
    if (!isLast && params.throttleMs > 0) {
      await delay(params.scheduler, params.throttleMs, params.signal);
    }
  }

  if (!params.isCurrent()) return;
  params.onUpdate({
    status: 'ready',
    auditId: params.auditId,
    total: params.total,
    scanned,
    failedWaybills,
  });
}

async function fetchReportWaybills(
  api: AuditApi,
  report: AuditReportTarget,
  locationId: number,
  signal: AbortSignal,
): Promise<AuditOutcome<readonly string[]>> {
  const embed = await api.fetchReportEmbedUrl(report, locationId, signal);
  if (!embed.success) return embed;
  return api.fetchCardWaybills(embed.value, signal);
}

async function fetchAllAlreadyScanned(
  api: AuditApi,
  auditId: string,
  signal: AbortSignal,
): Promise<AuditOutcome<readonly string[]>> {
  const collected: string[] = [];
  let pageNo = 1;
  let totalCount = 0;

  while (pageNo <= MAX_RECORD_PAGES) {
    const page = await api.fetchRecordsPage(auditId, pageNo, totalCount, signal);
    if (!page.success) return page;
    collected.push(...page.value.waybills);
    totalCount = page.value.totalCount;
    if (
      page.value.waybills.length === 0 ||
      collected.length >= totalCount ||
      page.value.pageSize === 0
    ) {
      break;
    }
    pageNo += 1;
  }

  return { success: true, value: collected };
}

async function scanWithRetry(
  api: AuditApi,
  waybill: string,
  maxRetries: number,
  signal: AbortSignal,
): Promise<AuditOutcome<void>> {
  let attempt = 0;
  while (true) {
    const result = await api.scanWaybill(waybill, signal);
    if (result.success) return result;
    const isTransient = result.reason === 'network' || result.reason === 'rate-limited';
    if (!isTransient || attempt >= maxRetries || signal.aborted) {
      return result;
    }
    attempt += 1;
  }
}

function firstError(...outcomes: readonly AuditOutcome<unknown>[]): AuditFailureCode | undefined {
  for (const outcome of outcomes) {
    if (!outcome.success) return outcome.reason;
  }
  return undefined;
}

function delay(scheduler: AuditScheduler, ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const finish = (): void => {
      cancel();
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const cancel = scheduler.schedule(finish, ms);
    signal.addEventListener('abort', finish, { once: true });
  });
}
