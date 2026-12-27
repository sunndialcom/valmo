import { describe, expect, it } from 'vitest';
import {
  extractMetabaseEmbedToken,
  extractWaybillsFromMetabasePayload,
  isAuditListRoute,
  mergeUniqueWaybills,
  parseAuditIdFromPathname,
  parseLocationIdFromAuditCode,
  parseLocationIdFromCheckUrl,
  shouldUseSubmitAudit,
} from '../../../../src/models/inventory/audit';

describe('inventory audit models', () => {
  it('matches audit list and form routes strictly', () => {
    expect(isAuditListRoute('/captain/inventory/audit')).toBe(true);
    expect(isAuditListRoute('/captain/inventory/audit/')).toBe(true);
    expect(isAuditListRoute('/captain/inventory/awb')).toBe(false);

    expect(parseAuditIdFromPathname('/captain/inventory/form/audit/12345')).toBe('12345');
    expect(parseAuditIdFromPathname('/captain/inventory/form/audit/12345/')).toBe('12345');
    expect(parseAuditIdFromPathname('/captain/inventory/form/audit/abc')).toBeUndefined();
    expect(parseAuditIdFromPathname('/captain/inventory/audit')).toBeUndefined();
  });

  it('extracts locationId from check URLs and audit codes', () => {
    expect(
      parseLocationIdFromCheckUrl(
        'https://console.valmo.in/api/valmo-captain/hub/audit/check/5926948',
      ),
    ).toBe(5926948);
    expect(parseLocationIdFromCheckUrl('https://console.valmo.in/other')).toBeUndefined();
    expect(parseLocationIdFromAuditCode('AUD-5926948-271226065255633')).toBe(5926948);
    expect(parseLocationIdFromAuditCode('NO-MATCH')).toBeUndefined();
  });

  it('extracts Metabase embed token from URL', () => {
    expect(
      extractMetabaseEmbedToken(
        'https://valmo-metabase.meeshogcp.in/embed/question/eyJ.abc.sig#bordered=true',
      ),
    ).toBe('eyJ.abc.sig');
    expect(extractMetabaseEmbedToken('https://example.com/not-embed')).toBeUndefined();
  });

  it('deduplicates, trims, and sorts merged waybills', () => {
    expect(mergeUniqueWaybills(['  VL2 ', 'VL1', ''], ['VL1', 'VL3', '   '])).toEqual([
      'VL1',
      'VL2',
      'VL3',
    ]);
  });

  it('normalizes both row-object and cols/rows Metabase payloads', () => {
    expect(
      extractWaybillsFromMetabasePayload([{ waybill_no: 'VL10' }, { waybillNo: ' VL20 ' }]),
    ).toEqual(['VL10', 'VL20']);

    expect(
      extractWaybillsFromMetabasePayload({
        data: {
          cols: [{ name: 'other' }, { name: 'waybill_no' }],
          rows: [
            [1, 'VL30'],
            [2, 'VL40'],
          ],
        },
      }),
    ).toEqual(['VL30', 'VL40']);

    expect(extractWaybillsFromMetabasePayload({ unexpected: true })).toBeUndefined();
  });

  it('returns false for Discard Audit only when empty and no manual scans', () => {
    expect(shouldUseSubmitAudit({ status: 'empty', auditId: '1' }, false)).toBe(false);
    expect(shouldUseSubmitAudit({ status: 'empty', auditId: '1' }, true)).toBe(true);
    expect(shouldUseSubmitAudit({ status: 'fetching-waybills', auditId: '1' }, false)).toBe(true);
    expect(
      shouldUseSubmitAudit(
        { status: 'scanning', auditId: '1', total: 3, scanned: 1, failed: 0 },
        false,
      ),
    ).toBe(true);
    expect(
      shouldUseSubmitAudit(
        { status: 'ready', auditId: '1', total: 3, scanned: 3, failedWaybills: [] },
        false,
      ),
    ).toBe(true);
    expect(shouldUseSubmitAudit({ status: 'error', auditId: '1', reason: 'network' }, false)).toBe(
      true,
    );
  });
});
