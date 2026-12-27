// src/repositories/inventory/audit.ts
import type { z } from 'zod';
import {
  AUDIT_RECORDS_PAGE_SIZE,
  AUDIT_REQUEST_TIMEOUT_MS,
  AuditCheckResponseSchema,
  AuditRecordsResponseSchema,
  EmbedUrlGenericResponseSchema,
  METABASE_ORIGIN,
  ScanWaybillResponseSchema,
  auditFailure as fail,
  extractMetabaseEmbedToken,
  extractWaybillsFromMetabasePayload,
  unwrapEmbedUrl,
  type AuditFailureCode,
  type AuditOutcome,
} from '../../models/inventory/audit';
import type { AuditApi, AuditScheduler } from '../../ports/inventory/audit';

export const VALMO_CONSOLE_ORIGIN = 'https://console.valmo.in';
const API_ROOT = '/api/valmo-captain';

export interface AuditApiOptions {
  readonly origin: string;
  readonly metabaseOrigin?: string;
  readonly fetch: typeof fetch;
  readonly scheduler: AuditScheduler;
}

/** Creates fetch adapters for Valmo Console audit and Metabase embed card endpoints. */
export function createAuditApi(options: AuditApiOptions): AuditApi {
  const metabaseOrigin = options.metabaseOrigin ?? METABASE_ORIGIN;

  return {
    checkAudit: async (locationId, signal) => {
      const reply = await requestConsoleJson(
        options,
        'GET',
        `/hub/audit/check/${encodeURIComponent(String(locationId))}`,
        undefined,
        signal,
        AuditCheckResponseSchema,
      );
      if (!reply.success) return reply;
      const inProgress = reply.value.auditInProgressID;
      return {
        success: true,
        value: {
          auditOn: reply.value.auditOn,
          ...(typeof inProgress === 'number' ? { auditInProgressId: String(inProgress) } : {}),
          ...(typeof reply.value.userName === 'string' ? { userName: reply.value.userName } : {}),
        },
      };
    },

    fetchRecordsPage: async (auditId, pageNo, totalCount, signal) => {
      const query = new URLSearchParams({
        pageNo: String(pageNo),
        pageSize: String(AUDIT_RECORDS_PAGE_SIZE),
        totalCount: String(totalCount),
      });
      const reply = await requestConsoleJson(
        options,
        'GET',
        `/hub/audit/${encodeURIComponent(auditId)}/records?${query.toString()}`,
        undefined,
        signal,
        AuditRecordsResponseSchema,
      );
      if (!reply.success) return reply;
      const waybills: string[] = [];
      for (const item of reply.value.scanList) {
        const raw = item.waybillNo ?? item.waybill_no;
        if (typeof raw === 'string' && raw.trim().length > 0) {
          waybills.push(raw.trim());
        }
      }
      return {
        success: true,
        value: {
          waybills,
          pageNo: reply.value.pageNo,
          pageSize: reply.value.pageSize,
          totalCount: reply.value.totalCount,
        },
      };
    },

    fetchReportEmbedUrl: async (report, locationId, signal) => {
      const reply = await requestConsoleJson(
        options,
        'POST',
        '/reports/embed-url-generic',
        {
          reportName: report.reportName,
          embedUrlGeneric: {
            resource: { question: report.questionId },
            params: { location_id: locationId },
          },
        },
        signal,
        EmbedUrlGenericResponseSchema,
      );
      if (!reply.success) return reply;
      return { success: true, value: unwrapEmbedUrl(reply.value) };
    },

    fetchCardWaybills: async (embedUrl, signal) => {
      const token = extractMetabaseEmbedToken(embedUrl);
      if (!token) return fail('invalid-response');
      const targetUrl = new URL(
        `/api/embed/card/${encodeURIComponent(token)}/query/json`,
        metabaseOrigin,
      );
      const response = await executeFetch(
        options,
        targetUrl,
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
          credentials: 'omit',
        },
        signal,
      );
      if (!response.success) return response;
      const statusFailure = checkStatus(response.value);
      if (statusFailure) return fail(statusFailure);
      try {
        const raw: unknown = await response.value.json();
        const waybills = extractWaybillsFromMetabasePayload(raw);
        return waybills ? { success: true, value: waybills } : fail('invalid-response');
      } catch {
        return fail('invalid-response');
      }
    },

    scanWaybill: async (waybillNo, signal) => {
      const reply = await requestConsoleJson(
        options,
        'PUT',
        '/hub/audit/scan',
        { waybillNo, scanType: 'KEYBOARD' },
        signal,
        ScanWaybillResponseSchema,
      );
      return reply.success ? { success: true, value: undefined } : reply;
    },
  };
}

async function requestConsoleJson<Value>(
  options: AuditApiOptions,
  method: 'GET' | 'POST' | 'PUT',
  path: string,
  body: unknown,
  signal: AbortSignal,
  schema: z.ZodType<Value, z.ZodTypeDef, unknown>,
): Promise<AuditOutcome<Value>> {
  if (options.origin !== VALMO_CONSOLE_ORIGIN) return fail('unauthorized');
  const url = new URL(API_ROOT + path, options.origin);
  const response = await executeFetch(
    options,
    url,
    {
      method,
      headers: {
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      credentials: 'include',
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
    signal,
  );
  if (!response.success) return response;
  const statusFailure = checkStatus(response.value);
  if (statusFailure) return fail(statusFailure);
  try {
    const parsed = schema.safeParse(await response.value.json());
    return parsed.success ? { success: true, value: parsed.data } : fail('invalid-response');
  } catch {
    return fail('invalid-response');
  }
}

async function executeFetch(
  options: AuditApiOptions,
  url: URL,
  init: RequestInit,
  signal: AbortSignal,
): Promise<AuditOutcome<Response>> {
  if (signal.aborted) return fail('route-disposed');
  const request = new AbortController();
  const abort = (): void => request.abort();
  signal.addEventListener('abort', abort, { once: true });
  const cancel = options.scheduler.schedule(abort, AUDIT_REQUEST_TIMEOUT_MS);
  try {
    const response = await options.fetch(url, {
      ...init,
      redirect: 'manual',
      signal: request.signal,
    });
    return { success: true, value: response };
  } catch {
    if (signal.aborted) return fail('route-disposed');
    return fail(request.signal.aborted ? 'timeout' : 'network');
  } finally {
    cancel();
    signal.removeEventListener('abort', abort);
  }
}

function checkStatus(response: Response): AuditFailureCode | undefined {
  if (
    response.type === 'opaqueredirect' ||
    response.redirected ||
    (response.status >= 300 && response.status < 400) ||
    response.status === 401 ||
    response.status === 403
  ) {
    return 'unauthorized';
  }
  if (response.status === 429) return 'rate-limited';
  if (!response.ok) return 'network';
  return undefined;
}
