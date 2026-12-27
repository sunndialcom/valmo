import { describe, expect, it, vi } from 'vitest';
import { INVENTORY_WAYBILL_REPORT } from '../../../../src/models/inventory/audit';
import { VALMO_CONSOLE_ORIGIN, createAuditApi } from '../../../../src/repositories/inventory/audit';

function createNoopScheduler() {
  return {
    schedule: () => () => undefined,
  };
}

describe('inventory audit repository', () => {
  it('requests enveloped embed URL and fetches Metabase card waybills', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            response: {
              embedUrl: 'https://valmo-metabase.meeshogcp.in/embed/question/tok-123#titled=true',
            },
            status: { code: 200, message: 'SUCCESS' },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ waybill_no: 'VL100' }, { waybill_no: 'VL200' }]), {
          status: 200,
        }),
      );

    const api = createAuditApi({
      origin: VALMO_CONSOLE_ORIGIN,
      fetch: fetchMock,
      scheduler: createNoopScheduler(),
    });
    const controller = new AbortController();

    const embed = await api.fetchReportEmbedUrl(
      INVENTORY_WAYBILL_REPORT,
      5926948,
      controller.signal,
    );
    expect(embed).toEqual({
      success: true,
      value: 'https://valmo-metabase.meeshogcp.in/embed/question/tok-123#titled=true',
    });

    if (!embed.success) return;
    const waybills = await api.fetchCardWaybills(embed.value, controller.signal);
    expect(waybills).toEqual({ success: true, value: ['VL100', 'VL200'] });
  });

  it('maps 401 and 429 responses to typed failures', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('{}', { status: 401 }))
      .mockResolvedValueOnce(new Response('{}', { status: 429 }));

    const api = createAuditApi({
      origin: VALMO_CONSOLE_ORIGIN,
      fetch: fetchMock,
      scheduler: createNoopScheduler(),
    });
    const controller = new AbortController();

    expect(await api.scanWaybill('VL1', controller.signal)).toEqual({
      success: false,
      reason: 'unauthorized',
    });
    expect(await api.scanWaybill('VL2', controller.signal)).toEqual({
      success: false,
      reason: 'rate-limited',
    });
  });

  it('scans waybill with KEYBOARD scanType payload', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ waybillNo: 'VL999' }), { status: 200 }));

    const api = createAuditApi({
      origin: VALMO_CONSOLE_ORIGIN,
      fetch: fetchMock,
      scheduler: createNoopScheduler(),
    });
    const result = await api.scanWaybill('VL999', new AbortController().signal);
    expect(result).toEqual({ success: true, value: undefined });
    const init = fetchMock.mock.calls[0]?.[1];
    expect(init?.method).toBe('PUT');
    expect(init?.body).toBe(JSON.stringify({ waybillNo: 'VL999', scanType: 'KEYBOARD' }));
  });
});
