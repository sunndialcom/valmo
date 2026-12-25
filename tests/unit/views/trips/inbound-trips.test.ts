import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createInboundTripsDispatchToast,
  inboundTripsDispatchView,
} from '../../../../src/views/trips/inbound-trips';
import type { InboundTripsDispatchExecute } from '../../../../src/ports/trips/inbound-trips';

const ROUTE = '/captain/trips/inbound';

const TABLE_HTML = `
  <table>
    <thead>
      <tr>
        <th>Trip No.</th>
        <th>Vehicle Number</th>
        <th>Route</th>
        <th>Origin</th>
        <th>Trip Status</th>
        <th>Started Time</th>
        <th>Completed Time</th>
        <th>Incoming Manifests</th>
        <th>Incoming Shipments</th>
        <th>Action</th>
        <th>Ongoing Action</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>TR-94037502-1409</td>
        <td>UP44CT4820</td>
        <td>PTS-E1/PTS/7/V6A</td>
        <td>PTS</td>
        <td>Pending</td>
        <td>2026-12-25 03:02 AM</td>
        <td>-</td>
        <td>8</td>
        <td>213</td>
        <td>
          <div class="flex gap-2">
            <button type="button" class="outline-btn">Print</button>
            <button type="button" class="primary-btn">Mark Arrived</button>
          </div>
        </td>
        <td></td>
      </tr>
      <tr>
        <td>TR-36890136-7214</td>
        <td>UP44CT4820</td>
        <td>PTS-E1/PTS/7/V6A</td>
        <td>PTS</td>
        <td>Completed</td>
        <td>2026-12-25 03:23 AM</td>
        <td>2026-12-25 05:31 AM</td>
        <td>10</td>
        <td>165</td>
        <td>
          <div class="flex gap-2">
            <button type="button" class="outline-btn">Print</button>
            <button type="button" class="primary-btn">Convert to outbound</button>
          </div>
        </td>
        <td></td>
      </tr>
      <tr>
        <td>TR-59561681-4238</td>
        <td>UP44CT4820</td>
        <td>PTS-E1/PTS/7/V6A</td>
        <td>PTS</td>
        <td>Converted To Outbound</td>
        <td>2026-12-24 03:22 AM</td>
        <td>2026-12-24 07:16 AM</td>
        <td>11</td>
        <td>245</td>
        <td>
          <div class="flex gap-2">
            <button type="button" class="outline-btn">Print</button>
          </div>
        </td>
        <td></td>
      </tr>
    </tbody>
  </table>
`;

function mount() {
  history.replaceState({}, '', ROUTE);
  document.body.innerHTML = TABLE_HTML;
  const execute = vi.fn<InboundTripsDispatchExecute>();
  const openTab = vi.fn<(url: string) => boolean>().mockReturnValue(true);
  const notify = vi.fn();
  const clearError = vi.fn();
  const view = inboundTripsDispatchView(document, {
    execute,
    openTab,
    notify,
    clearError,
  });
  return { view, execute, openTab, notify, clearError };
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('inbound-trips view', () => {
  it('injects dispatch icon button only in Completed rows after Convert to outbound', () => {
    const { view } = mount();
    try {
      const buttons = document.querySelectorAll<HTMLButtonElement>(
        'button.valmo-inbound-dispatch-button',
      );
      expect(buttons).toHaveLength(1);
      const button = buttons[0];
      expect(button?.getAttribute('data-valmo-dispatch-for')).toBe('TR-36890136-7214');
      expect(button?.previousElementSibling?.textContent).toBe('Convert to outbound');
      expect(button?.className).toContain('outline-btn');
    } finally {
      view.dispose();
    }
  });

  it('executes dispatch sequence, locks button while busy, and opens printUrl in a new tab', async () => {
    const { view, execute, openTab } = mount();
    try {
      let resolveJob!: (value: Awaited<ReturnType<InboundTripsDispatchExecute>>) => void;
      execute.mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveJob = resolve;
          }),
      );

      const button = document.querySelector<HTMLButtonElement>(
        'button.valmo-inbound-dispatch-button',
      );
      button?.click();

      expect(execute).toHaveBeenCalledTimes(1);
      expect(execute.mock.calls[0]?.[0]).toEqual({ tripCode: 'TR-36890136-7214' });
      expect(button?.disabled).toBe(true);
      expect(button?.getAttribute('aria-busy')).toBe('true');

      resolveJob({
        success: true,
        value: {
          tripCode: 'TR-36890136-7214',
          trlsId: 42,
          linkedConnectionCount: 2,
          printUrl:
            'https://console.valmo.in/captain/print_information?tripCode=TR-36890136-7214&formtype=tripSheet&trlsId=42',
        },
      });

      await vi.waitFor(() => expect(openTab).toHaveBeenCalledTimes(1));
      expect(openTab).toHaveBeenCalledWith(
        'https://console.valmo.in/captain/print_information?tripCode=TR-36890136-7214&formtype=tripSheet&trlsId=42',
      );
      expect(button?.disabled).toBe(false);
    } finally {
      view.dispose();
    }
  });

  it('notifies popup-blocked if openTab returns false', async () => {
    const { view, execute, openTab, notify } = mount();
    try {
      openTab.mockReturnValue(false);
      execute.mockResolvedValue({
        success: true,
        value: {
          tripCode: 'TR-36890136-7214',
          trlsId: 42,
          linkedConnectionCount: 1,
          printUrl:
            'https://console.valmo.in/captain/print_information?tripCode=TR-36890136-7214&formtype=tripSheet&trlsId=42',
        },
      });

      document.querySelector<HTMLButtonElement>('button.valmo-inbound-dispatch-button')?.click();
      await vi.waitFor(() => expect(notify).toHaveBeenCalledWith('popup-blocked'));
    } finally {
      view.dispose();
    }
  });

  it('unmounts buttons on route exit and avoids duplicates on re-entry', async () => {
    const { view } = mount();
    try {
      history.replaceState({}, '', '/captain/trips/outbound');
      view.refresh();
      await vi.waitFor(() =>
        expect(document.querySelector('.valmo-inbound-dispatch-button')).toBeNull(),
      );

      history.replaceState({}, '', ROUTE);
      view.refresh();
      await vi.waitFor(() =>
        expect(document.querySelectorAll('.valmo-inbound-dispatch-button')).toHaveLength(1),
      );
    } finally {
      view.dispose();
    }
  });

  it('renders and auto-dismisses the error toast', () => {
    vi.useFakeTimers();
    const toast = createInboundTripsDispatchToast(document, {
      schedule: (callback, delay) => {
        const timer = setTimeout(callback, delay);
        return () => clearTimeout(timer);
      },
    });
    toast.notify('no-pending-connections');
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(
      'No pending connection sheets found for this trip.',
    );
    vi.advanceTimersByTime(6_000);
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });
});
