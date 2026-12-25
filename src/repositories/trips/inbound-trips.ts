// src/repositories/trips/inbound-trips.ts
import { z } from 'zod';
import {
  ConnectionListResponseSchema,
  TripCodeSchema,
  inboundTripDispatchFailure as fail,
  type InboundTripDispatchFailureCode,
  type InboundTripDispatchOutcome,
} from '../../models/trips/inbound-trips';
import type {
  InboundTripsDispatchApi,
  InboundTripsDispatchScheduler,
} from '../../ports/trips/inbound-trips';

export const VALMO_CONSOLE_ORIGIN = 'https://console.valmo.in';
const API_ROOT = '/api/valmo-captain';
const REQUEST_TIMEOUT_MS = 15_000;
const PAGE_SIZE = 50;

// Minimal valid 1x1 black PNG (8-bit grayscale).
const BLACK_PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x00, 0x00, 0x00, 0x00, 0x3a, 0x7e, 0x9b,
  0x55, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x60, 0x00, 0x00, 0x00,
  0x02, 0x00, 0x01, 0xe2, 0x21, 0xbc, 0x33, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);

const LinkConnectionResponseSchema = z.object({
  connectionStatus: z.string().trim().min(1),
});

const UploadResponseSchema = z.object({
  fileUrl: z.string().url(),
  success: z.literal(true),
});

const OutboundTripsResponseSchema = z.object({
  tripData: z.array(
    z.object({
      tripCode: TripCodeSchema,
      trlsId: z.number().int().positive().nullable().optional(),
    }),
  ),
});

export interface InboundTripsDispatchApiOptions {
  readonly origin: string;
  readonly fetch: typeof fetch;
  readonly scheduler: InboundTripsDispatchScheduler;
}

export function createBlackPngBlob(): Blob {
  return new Blob([BLACK_PNG_BYTES], { type: 'image/png' });
}

/** Creates same-origin fetch adapters for the Inbound Trips dispatch workflow. */
export function createInboundTripsDispatchApi(
  options: InboundTripsDispatchApiOptions,
): InboundTripsDispatchApi {
  return {
    convertToOutbound: (tripCode, signal) =>
      requestVoid(
        options,
        'PUT',
        `/hub/trip/${encodeURIComponent(tripCode)}/convert-to-outbound`,
        undefined,
        signal,
      ),
    fetchPendingConnections: async (tripCode, pageNo, signal) => {
      const reply = await requestJson(
        options,
        'POST',
        '/hub/trip/connection-list',
        {
          tripCode,
          pageNo,
          pageSize: PAGE_SIZE,
          connectionStatus: ['PENDING'],
        },
        signal,
        ConnectionListResponseSchema,
      );
      if (!reply.success) return reply;
      return {
        success: true,
        value: {
          currentPageNo: reply.value.currentPageNo,
          maxPage: reply.value.maxPage,
          connectionCodes: reply.value.connectionDetails.map((item) => item.connectionCode),
        },
      };
    },
    linkConnection: async (tripCode, connectionCode, signal) => {
      const reply = await requestJson(
        options,
        'PUT',
        '/hub/trip/link/connection',
        { tripCode, connectionCode },
        signal,
        LinkConnectionResponseSchema,
      );
      return reply.success ? { success: true, value: undefined } : reply;
    },
    loadTrip: (tripCode, signal) =>
      requestVoid(
        options,
        'PUT',
        `/hub/trip/${encodeURIComponent(tripCode)}/load`,
        undefined,
        signal,
      ),
    uploadBlackImage: async (signal) => {
      const form = new FormData();
      form.append('file', createBlackPngBlob(), 'dispatch.png');
      form.append('path', 'trip-dispatch');
      form.append('filename', 'trip-dispatch');
      const reply = await requestForm(options, '/log10/common/upload', form, signal);
      if (!reply.success) {
        return reply.reason === 'invalid-response' || reply.reason === 'network'
          ? fail('upload-failed')
          : reply;
      }
      return { success: true, value: reply.value.fileUrl };
    },
    dispatchTrip: (tripCode, imageUrl, signal) =>
      requestVoid(
        options,
        'PUT',
        `/hub/trip/${encodeURIComponent(tripCode)}/dispatch`,
        { confirmationMethod: 'IMAGE', confirmationValue: imageUrl },
        signal,
      ),
    fetchOutboundTrlsId: async (tripCode, startMs, endMs, signal) => {
      const reply = await requestJson(
        options,
        'POST',
        '/hub/trip/outbound-trips',
        {
          filters: {
            startDate: startMs,
            endDate: endMs,
            tripStatus: ['PENDING', 'LOADED', 'DISPATCHED'],
          },
          pageNo: 1,
          pageSize: PAGE_SIZE,
        },
        signal,
        OutboundTripsResponseSchema,
      );
      if (!reply.success) return reply;
      const match = reply.value.tripData.find((trip) => trip.tripCode === tripCode);
      return typeof match?.trlsId === 'number'
        ? { success: true, value: match.trlsId }
        : fail('invalid-response');
    },
  };
}

async function requestJson<Value>(
  options: InboundTripsDispatchApiOptions,
  method: 'POST' | 'PUT',
  path: string,
  body: unknown,
  signal: AbortSignal,
  schema: z.ZodType<Value, z.ZodTypeDef, unknown>,
): Promise<InboundTripDispatchOutcome<Value>> {
  const response = await executeFetch(
    options,
    path,
    {
      method,
      headers: {
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
    signal,
  );
  if (!response.success) return response;
  return parseJsonBody(response.value, schema);
}

async function requestVoid(
  options: InboundTripsDispatchApiOptions,
  method: 'PUT',
  path: string,
  body: unknown,
  signal: AbortSignal,
): Promise<InboundTripDispatchOutcome<void>> {
  const response = await executeFetch(
    options,
    path,
    {
      method,
      headers: {
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
    signal,
  );
  if (!response.success) return response;
  const statusFailure = checkStatus(response.value);
  return statusFailure ? fail(statusFailure) : { success: true, value: undefined };
}

async function requestForm(
  options: InboundTripsDispatchApiOptions,
  path: string,
  form: FormData,
  signal: AbortSignal,
): Promise<InboundTripDispatchOutcome<z.output<typeof UploadResponseSchema>>> {
  const response = await executeFetch(
    options,
    path,
    {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: form,
    },
    signal,
  );
  if (!response.success) return response;
  return parseJsonBody(response.value, UploadResponseSchema);
}

async function executeFetch(
  options: InboundTripsDispatchApiOptions,
  path: string,
  init: RequestInit,
  signal: AbortSignal,
): Promise<InboundTripDispatchOutcome<Response>> {
  if (options.origin !== VALMO_CONSOLE_ORIGIN) return fail('unauthorized');
  if (signal.aborted) return fail('route-disposed');
  const request = new AbortController();
  const abort = (): void => request.abort();
  signal.addEventListener('abort', abort, { once: true });
  const cancel = options.scheduler.schedule(abort, REQUEST_TIMEOUT_MS);
  try {
    const response = await options.fetch(new URL(API_ROOT + path, options.origin), {
      ...init,
      credentials: 'include',
      redirect: 'manual',
      signal: request.signal,
    });
    return { success: true, value: response };
  } catch {
    return fail(signal.aborted ? 'route-disposed' : request.signal.aborted ? 'timeout' : 'network');
  } finally {
    cancel();
    signal.removeEventListener('abort', abort);
  }
}

async function parseJsonBody<Value>(
  response: Response,
  schema: z.ZodType<Value, z.ZodTypeDef, unknown>,
): Promise<InboundTripDispatchOutcome<Value>> {
  const statusFailure = checkStatus(response);
  if (statusFailure) return fail(statusFailure);
  try {
    const parsed = schema.safeParse(await response.json());
    return parsed.success ? { success: true, value: parsed.data } : fail('invalid-response');
  } catch {
    return fail('invalid-response');
  }
}

function checkStatus(response: Response): InboundTripDispatchFailureCode | undefined {
  if (
    response.type === 'opaqueredirect' ||
    response.redirected ||
    (response.status >= 300 && response.status < 400) ||
    [401, 403].includes(response.status)
  ) {
    return 'unauthorized';
  }
  if (response.status === 429) return 'rate-limited';
  if (!response.ok) return 'network';
  return undefined;
}
