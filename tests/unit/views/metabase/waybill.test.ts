import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMetabaseWaybillLinks } from '../../../../src/views/metabase/waybill';

const CONSOLE_ORIGIN = 'https://console.valmo.in';

const INVENTORY_TABLE = `
  <table>
    <thead><tr><th>waybill_no ↑</th><th>locations</th><th>Customer</th></tr></thead>
    <tbody>
      <tr><td>VL0086428064436</td><td>Hajipur-844124</td><td>MEESHO</td></tr>
      <tr><td>VL0086426231167</td><td>Hajipur-844124</td><td>MEESHO</td></tr>
    </tbody>
  </table>
`;

const RTO_TABLE = `
  <table>
    <thead><tr><th>Waybill No</th><th>Current Location</th><th>Waybill Status</th></tr></thead>
    <tbody>
      <tr><td>VL0086410143370</td><td>E1/PTS/7/U3Z</td><td>RTO_IN</td></tr>
    </tbody>
  </table>
`;

afterEach(() => {
  document.body.replaceChildren();
});

describe('metabase/waybill view', () => {
  it('enhances waybill_no and Waybill No cells and posts message on click and Enter', () => {
    document.body.innerHTML = INVENTORY_TABLE;
    const postMessageSpy = vi
      .spyOn(window.parent, 'postMessage')
      .mockImplementation(() => undefined);
    const controller = createMetabaseWaybillLinks(document, { consoleOrigin: CONSOLE_ORIGIN });

    try {
      const cells = document.querySelectorAll<HTMLTableCellElement>(
        'td[data-valmo-waybill-link="true"]',
      );
      expect(cells).toHaveLength(2);
      expect(cells[0]?.getAttribute('role')).toBe('button');
      expect(cells[0]?.getAttribute('tabindex')).toBe('0');

      cells[0]?.click();
      expect(postMessageSpy).toHaveBeenCalledTimes(1);
      expect(postMessageSpy.mock.calls[0]?.[0]).toMatchObject({
        type: 'valmo:open-waybill-tracking',
        waybillNo: 'VL0086428064436',
      });
      expect(postMessageSpy.mock.calls[0]?.[1]).toBe(CONSOLE_ORIGIN);

      cells[1]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expect(postMessageSpy).toHaveBeenCalledTimes(2);
      expect(postMessageSpy.mock.calls[1]?.[0]).toMatchObject({
        type: 'valmo:open-waybill-tracking',
        waybillNo: 'VL0086426231167',
      });
    } finally {
      controller.dispose();
    }
  });

  it('re-enhances dynamically added rows and restores focus with preventScroll on close', async () => {
    document.body.innerHTML = RTO_TABLE;
    const postMessageSpy = vi
      .spyOn(window.parent, 'postMessage')
      .mockImplementation(() => undefined);
    const controller = createMetabaseWaybillLinks(document, { consoleOrigin: CONSOLE_ORIGIN });

    try {
      const cell = document.querySelector<HTMLTableCellElement>(
        'td[data-valmo-waybill-link="true"]',
      );
      expect(cell?.textContent).toBe('VL0086410143370');
      const focusSpy = vi.spyOn(cell as HTMLTableCellElement, 'focus');

      cell?.click();
      const requestId = (postMessageSpy.mock.calls[0]?.[0] as { requestId: string }).requestId;

      window.dispatchEvent(
        new MessageEvent('message', {
          origin: CONSOLE_ORIGIN,
          source: window.parent,
          data: { type: 'valmo:waybill-tracking-closed', requestId },
        }),
      );

      expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true });

      const tbody = document.querySelector('tbody');
      const newRow = document.createElement('tr');
      newRow.innerHTML = '<td>VL0086417104282</td><td>E1/PTS/7/U3Z</td><td>RTO_IN</td>';
      tbody?.appendChild(newRow);

      await vi.waitFor(() => {
        expect(document.querySelectorAll('td[data-valmo-waybill-link="true"]')).toHaveLength(2);
      });
    } finally {
      controller.dispose();
    }
  });
});
