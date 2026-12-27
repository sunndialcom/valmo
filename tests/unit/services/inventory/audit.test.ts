import { describe, expect, it, vi } from 'vitest';
import type { AuditRunState } from '../../../../src/models/inventory/audit';
import type { AuditApi, AuditScheduler } from '../../../../src/ports/inventory/audit';
import { createAuditController } from '../../../../src/services/inventory/audit';

function createImmediateScheduler(): AuditScheduler {
  return {
    schedule: (callback) => {
      callback();
      return () => undefined;
    },
  };
}

function createFakeApi(overrides: Partial<AuditApi> = {}): AuditApi {
  return {
    checkAudit: vi.fn(async () => ({ success: true as const, value: { auditOn: true } })),
    fetchRecordsPage: vi.fn(async () => ({
      success: true as const,
      value: { waybills: [], pageNo: 1, pageSize: 50, totalCount: 0 },
    })),
    fetchReportEmbedUrl: vi.fn(async (report) => ({
      success: true as const,
      value: `https://valmo-metabase.meeshogcp.in/embed/question/tok-${report.questionId}`,
    })),
    fetchCardWaybills: vi.fn(async (url) => ({
      success: true as const,
      value: url.includes('1953') ? ['VL1', 'VL2'] : ['VL2', 'VL3'],
    })),
    scanWaybill: vi.fn(async () => ({ success: true as const, value: undefined })),
    ...overrides,
  };
}

describe('inventory audit controller', () => {
  it('merges inventory and RTO waybills, skips already scanned, and scans remaining to 0 missed', async () => {
    const api = createFakeApi({
      fetchRecordsPage: vi.fn(async () => ({
        success: true as const,
        value: { waybills: ['VL1'], pageNo: 1, pageSize: 50, totalCount: 1 },
      })),
    });
    const controller = createAuditController({
      api,
      scheduler: createImmediateScheduler(),
      throttleMs: 0,
    });
    const states: AuditRunState[] = [];
    controller.subscribe((next) => states.push(next));

    await controller.startForAudit('2428230', 5926948);

    expect(api.scanWaybill).toHaveBeenCalledTimes(2);
    expect(api.scanWaybill).toHaveBeenNthCalledWith(1, 'VL2', expect.any(AbortSignal));
    expect(api.scanWaybill).toHaveBeenNthCalledWith(2, 'VL3', expect.any(AbortSignal));
    expect(controller.getState()).toEqual({
      status: 'ready',
      auditId: '2428230',
      total: 3,
      scanned: 3,
      failedWaybills: [],
    });
    expect(states.some((s) => s.status === 'fetching-waybills')).toBe(true);
    expect(states.some((s) => s.status === 'scanning')).toBe(true);
  });

  it('transitions to empty when both reports succeed with zero waybills', async () => {
    const api = createFakeApi({
      fetchCardWaybills: vi.fn(async () => ({ success: true as const, value: [] })),
    });
    const controller = createAuditController({
      api,
      scheduler: createImmediateScheduler(),
      throttleMs: 0,
    });

    await controller.startForAudit('2428232', 5926948);

    expect(api.scanWaybill).not.toHaveBeenCalled();
    expect(controller.getState()).toEqual({ status: 'empty', auditId: '2428232' });
  });

  it('fails closed if one report source errors', async () => {
    const api = createFakeApi({
      fetchCardWaybills: vi.fn(async (url) =>
        url.includes('2008')
          ? { success: false as const, reason: 'network' as const }
          : { success: true as const, value: ['VL1'] },
      ),
    });
    const controller = createAuditController({
      api,
      scheduler: createImmediateScheduler(),
      throttleMs: 0,
    });

    await controller.startForAudit('2428233', 5926948);

    expect(api.scanWaybill).not.toHaveBeenCalled();
    expect(controller.getState()).toEqual({
      status: 'error',
      auditId: '2428233',
      reason: 'network',
    });
  });

  it('retries transient scan failures once and exposes persistent failures for retryFailed', async () => {
    let vl2Calls = 0;
    const api = createFakeApi({
      fetchCardWaybills: vi.fn(async (url) => ({
        success: true as const,
        value: url.includes('1953') ? ['VL1'] : ['VL2'],
      })),
      scanWaybill: vi.fn(async (waybill) => {
        if (waybill === 'VL2') {
          vl2Calls += 1;
          if (vl2Calls <= 2) return { success: false as const, reason: 'network' as const };
        }
        return { success: true as const, value: undefined };
      }),
    });
    const controller = createAuditController({
      api,
      scheduler: createImmediateScheduler(),
      throttleMs: 0,
      maxRetries: 1,
    });

    await controller.startForAudit('2428234', 5926948);
    expect(controller.getState()).toEqual({
      status: 'ready',
      auditId: '2428234',
      total: 2,
      scanned: 1,
      failedWaybills: ['VL2'],
    });

    await controller.retryFailed();
    expect(controller.getState()).toEqual({
      status: 'ready',
      auditId: '2428234',
      total: 2,
      scanned: 2,
      failedWaybills: [],
    });
  });
});
