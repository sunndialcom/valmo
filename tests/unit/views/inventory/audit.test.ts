// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuditRunState } from '../../../../src/models/inventory/audit';
import type { AuditController, AuditStateListener } from '../../../../src/ports/inventory/audit';
import { createInventoryAuditView } from '../../../../src/views/inventory/audit';

function createStubController(initial: AuditRunState = { status: 'idle' }) {
  let state: AuditRunState = initial;
  const listeners = new Set<AuditStateListener>();
  const startForAudit = vi.fn(async () => undefined);
  const retryFailed = vi.fn(async () => undefined);
  const cancel = vi.fn(() => {
    state = { status: 'idle' };
    for (const listener of listeners) listener(state);
  });

  const controller: AuditController = {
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

  return {
    controller,
    startForAudit,
    retryFailed,
    cancel,
    emit(next: AuditRunState) {
      state = next;
      for (const listener of listeners) listener(state);
    },
  };
}

function mountCloseDialog(buttonText: string, copy: string): HTMLButtonElement {
  const dialog = document.createElement('div');
  dialog.setAttribute('role', 'dialog');

  const title = document.createElement('h2');
  title.textContent = 'CONFIRM CLOSE AUDIT';
  const paragraph = document.createElement('p');
  paragraph.textContent = copy;
  const cancelBtn = document.createElement('button');
  cancelBtn.textContent = 'No, Continue Audit';
  const confirmBtn = document.createElement('button');
  confirmBtn.textContent = buttonText;

  dialog.append(title, paragraph, cancelBtn, confirmBtn);
  document.body.append(dialog);
  return confirmBtn;
}

describe('inventory audit view', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    history.replaceState(null, '', '/');
  });

  it('starts auto-audit once on form route and mutates Discard Audit to Submit Audit', () => {
    history.replaceState(null, '', '/captain/inventory/form/audit/2428230');
    const stub = createStubController();
    const view = createInventoryAuditView(document, {
      controller: stub.controller,
      resolveLocationId: () => 5926948,
    });

    expect(stub.startForAudit).toHaveBeenCalledTimes(1);
    expect(stub.startForAudit).toHaveBeenCalledWith('2428230', 5926948);

    const confirmBtn = mountCloseDialog(
      'Discard Audit',
      'Do you want to close the audit without scanning any shipments? This will discard the current audit.',
    );

    stub.emit({ status: 'scanning', auditId: '2428230', total: 5, scanned: 2, failed: 0 });
    expect(confirmBtn.textContent).toBe('Submit Audit');
    expect(confirmBtn.disabled).toBe(true);
    expect(confirmBtn.getAttribute('aria-busy')).toBe('true');

    stub.emit({
      status: 'ready',
      auditId: '2428230',
      total: 5,
      scanned: 5,
      failedWaybills: [],
    });
    expect(confirmBtn.textContent).toBe('Submit Audit');
    expect(confirmBtn.disabled).toBe(false);
    expect(confirmBtn.getAttribute('aria-busy')).toBeNull();
    expect(document.querySelector('.valmo-audit-banner')?.textContent).toContain('0 missing');

    view.dispose();
  });

  it('preserves Discard Audit when hub has zero inventory and zero RTO waybills', () => {
    history.replaceState(null, '', '/captain/inventory/form/audit/2428232');
    const stub = createStubController();
    const view = createInventoryAuditView(document, {
      controller: stub.controller,
      resolveLocationId: () => 5926948,
    });

    const confirmBtn = mountCloseDialog(
      'Discard Audit',
      'Do you want to close the audit without scanning any shipments? This will discard the current audit.',
    );
    stub.emit({ status: 'empty', auditId: '2428232' });

    expect(confirmBtn.textContent).toBe('Discard Audit');
    expect(confirmBtn.disabled).toBe(false);

    view.dispose();
  });

  it('does not trigger a MutationObserver loop when rendering the banner', async () => {
    history.replaceState(null, '', '/captain/inventory/form/audit/2428235');
    const resolveLocationId = vi.fn(() => 5926948);
    const stub = createStubController();
    const view = createInventoryAuditView(document, {
      controller: stub.controller,
      resolveLocationId,
    });

    stub.emit({ status: 'fetching-waybills', auditId: '2428235' });
    const firstParagraph = document.querySelector('.valmo-audit-banner p');
    const callsAfterEmit = resolveLocationId.mock.calls.length;

    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(resolveLocationId.mock.calls.length).toBe(callsAfterEmit);
    expect(document.querySelector('.valmo-audit-banner p')).toBe(firstParagraph);

    view.dispose();
  });
});
