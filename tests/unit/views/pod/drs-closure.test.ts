import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createRvpShipmentPrintLabelToast,
  rvpShipmentPrintLabel,
} from '../../../../src/views/pod/drs-closure';
import type {
  RvpShipmentPrintLabelPrepare,
  RvpShipmentPrintLabelPrint,
} from '../../../../src/ports/pod/drs-closure';

const ROUTE = '/captain/pod/drs-closure';
const TOOLBAR =
  '<div><input placeholder="Select Delivery Executive" value="Test Executive" readonly><button>Validate FE</button></div>';

function mount(): {
  view: ReturnType<typeof rvpShipmentPrintLabel>;
  prepare: ReturnType<typeof vi.fn<RvpShipmentPrintLabelPrepare>>;
  print: ReturnType<typeof vi.fn<RvpShipmentPrintLabelPrint>>;
  notify: ReturnType<typeof vi.fn>;
} {
  history.replaceState({}, '', ROUTE);
  document.body.innerHTML = TOOLBAR;
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue(
    Object.assign([new DOMRect()], { item: () => null }),
  );
  const prepare = vi.fn<RvpShipmentPrintLabelPrepare>();
  const print = vi.fn<RvpShipmentPrintLabelPrint>();
  const notify = vi.fn();
  const view = rvpShipmentPrintLabel(document, { prepare, print, notify, clearError: vi.fn() });
  return { view, prepare, print, notify };
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('RvpShipmentPrintLabel view', () => {
  it('mounts after Validate FE and locks while awaiting print handoff', async () => {
    const { view, prepare, print } = mount();
    try {
      prepare.mockResolvedValue({ success: true, value: { html: 'document', count: 2 } });
      print.mockImplementation(async () => new Promise(() => undefined));
      const button = document.querySelector<HTMLButtonElement>('.valmo-rvp-print-button');
      expect(button?.previousElementSibling?.textContent).toBe('Validate FE');
      button?.click();
      button?.click();
      await vi.waitFor(() => expect(print).toHaveBeenCalledTimes(1));
      expect(prepare).toHaveBeenCalledTimes(1);
      expect(prepare.mock.calls[0]?.[0]).toEqual({ kind: 'name', name: 'Test Executive' });
      expect(button?.disabled).toBe(true);
    } finally {
      view.dispose();
    }
  });
  it('does not print if the executive changes while preparing', async () => {
    const { view, prepare, print, notify } = mount();
    try {
      prepare.mockImplementation(
        async (_selection, signal) =>
          new Promise((resolve) => {
            signal.addEventListener(
              'abort',
              () => resolve({ success: false, reason: 'route-disposed' }),
              { once: true },
            );
          }),
      );
      document.querySelector<HTMLButtonElement>('.valmo-rvp-print-button')?.click();
      const picker = document.querySelector('input');
      if (!picker) throw new Error('Missing test picker');
      picker.value = 'Another Executive';
      picker.dispatchEvent(new Event('change', { bubbles: true }));
      await vi.waitFor(() => expect(notify).toHaveBeenCalledExactlyOnceWith('stale-selection'));
      expect(print).not.toHaveBeenCalled();
    } finally {
      view.dispose();
    }
  });
  it('aborts preparation when the toolbar is replaced with the same visible selection', async () => {
    const { view, prepare, print, notify } = mount();
    try {
      prepare.mockImplementation(
        async (_selection, signal) =>
          new Promise((resolve) => {
            signal.addEventListener(
              'abort',
              () => resolve({ success: true, value: { html: 'stale document', count: 1 } }),
              { once: true },
            );
          }),
      );
      document.querySelector<HTMLButtonElement>('.valmo-rvp-print-button')?.click();
      const signal = prepare.mock.calls[0]?.[1];
      document.body.innerHTML = TOOLBAR;
      await vi.waitFor(() => expect(notify).toHaveBeenCalledWith('stale-selection'));
      expect(signal?.aborted).toBe(true);
      expect(print).not.toHaveBeenCalled();
      expect(document.querySelectorAll('.valmo-rvp-print-button')).toHaveLength(1);
    } finally {
      view.dispose();
    }
  });
  it('unmounts on route exit and does not duplicate on re-entry', async () => {
    const { view } = mount();
    try {
      history.replaceState({}, '', '/captain/pod/live');
      view.refresh();
      await vi.waitFor(() => expect(document.querySelector('.valmo-rvp-print-button')).toBeNull());
      document.body.innerHTML = TOOLBAR;
      history.replaceState({}, '', ROUTE);
      view.refresh();
      await vi.waitFor(() =>
        expect(document.querySelectorAll('.valmo-rvp-print-button')).toHaveLength(1),
      );
    } finally {
      view.dispose();
    }
  });
  it('announces and dismisses one toast, pausing while focused', () => {
    vi.useFakeTimers();
    const toast = createRvpShipmentPrintLabelToast(document, {
      schedule: (callback, delay) => {
        const timer = setTimeout(callback, delay);
        return () => clearTimeout(timer);
      },
    });
    toast.notify('network');
    toast.notify('empty-batch');
    expect(document.querySelectorAll('[role="alert"]')).toHaveLength(1);
    expect(document.querySelector('[role="alert"]')?.textContent).toContain('No RVP');
    const close = document.querySelector<HTMLButtonElement>('[aria-label="Dismiss error"]');
    close?.focus();
    vi.advanceTimersByTime(7_000);
    expect(close?.isConnected).toBe(true);
    close?.click();
    expect(document.querySelector('[role="alert"]')).toBeNull();
    toast.notify('timeout');
    vi.advanceTimersByTime(6_000);
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });
});
