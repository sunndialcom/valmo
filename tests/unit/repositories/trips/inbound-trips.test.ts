import { describe, expect, it, vi } from 'vitest';
import {
  VALMO_CONSOLE_ORIGIN,
  createBlackPngBlob,
  createInboundTripsDispatchApi,
} from '../../../../src/repositories/trips/inbound-trips';
import type { InboundTripsDispatchScheduler } from '../../../../src/ports/trips/inbound-trips';

const scheduler: InboundTripsDispatchScheduler = {
  schedule: (callback, delayMs) => {
    const timer = setTimeout(callback, delayMs);
    return () => clearTimeout(timer);
  },
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('inbound-trips repository', () => {
  it('generates a valid minimal PNG blob', async () => {
    const blob = createBlackPngBlob();
    expect(blob.type).toBe('image/png');
    expect(blob.size).toBe(67);
    const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(blob);
    });
    const bytes = new Uint8Array(buffer);
    expect(bytes.slice(0, 4)).toEqual(new Uint8Array([0x89, 0x50, 0x4e, 0x47]));
  });

  it('rejects non-console origin without calling fetch', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const api = createInboundTripsDispatchApi({
      origin: 'https://evil.example',
      fetch: fetchMock,
      scheduler,
    });

    const result = await api.convertToOutbound('TR-1', new AbortController().signal);
    expect(result).toEqual({ success: false, reason: 'unauthorized' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('calls convert, connection-list, link, load, upload, dispatch, and outbound-trips', async () => {
    const calls: Array<{ url: string; method: string; body: unknown }> = [];
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.push({ url, method, body: init?.body });

      if (url.endsWith('/hub/trip/connection-list')) {
        return jsonResponse({
          currentPageNo: 1,
          maxPage: 1,
          connectionDetails: [{ connectionCode: '840985470' }, { connectionCode: '154108943' }],
        });
      }
      if (url.endsWith('/hub/trip/link/connection')) {
        return jsonResponse({ connectionStatus: 'LINKED' });
      }
      if (url.endsWith('/log10/common/upload')) {
        return jsonResponse({
          fileUrl: 'https://storage.googleapis.com/bucket/dispatch.png',
          success: true,
        });
      }
      if (url.endsWith('/hub/trip/outbound-trips')) {
        return jsonResponse({
          tripData: [{ tripCode: 'TR-1', trlsId: 27804463 }],
        });
      }
      return new Response(null, { status: 200 });
    });

    const api = createInboundTripsDispatchApi({
      origin: VALMO_CONSOLE_ORIGIN,
      fetch: fetchMock,
      scheduler,
    });
    const signal = new AbortController().signal;

    expect(await api.convertToOutbound('TR-1', signal)).toEqual({
      success: true,
      value: undefined,
    });
    expect(await api.fetchPendingConnections('TR-1', 1, signal)).toEqual({
      success: true,
      value: {
        currentPageNo: 1,
        maxPage: 1,
        connectionCodes: ['840985470', '154108943'],
      },
    });
    expect(await api.linkConnection('TR-1', '840985470', signal)).toEqual({
      success: true,
      value: undefined,
    });
    expect(await api.loadTrip('TR-1', signal)).toEqual({ success: true, value: undefined });
    expect(await api.uploadBlackImage(signal)).toEqual({
      success: true,
      value: 'https://storage.googleapis.com/bucket/dispatch.png',
    });
    expect(
      await api.dispatchTrip('TR-1', 'https://storage.googleapis.com/bucket/dispatch.png', signal),
    ).toEqual({ success: true, value: undefined });
    expect(await api.fetchOutboundTrlsId('TR-1', 100, 200, signal)).toEqual({
      success: true,
      value: 27804463,
    });

    const uploadCall = calls.find((entry) => entry.url.endsWith('/log10/common/upload'));
    expect(uploadCall?.body).toBeInstanceOf(FormData);
    const form = uploadCall?.body as FormData;
    expect(form.get('path')).toBe('trip-dispatch');
    expect(form.get('filename')).toBe('trip-dispatch');
    expect(form.get('file')).toBeInstanceOf(Blob);
  });
});
