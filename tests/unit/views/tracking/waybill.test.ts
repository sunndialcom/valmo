import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWaybillHistoryOverlay } from '../../../../src/views/tracking/waybill';

const METABASE_ORIGIN = 'https://valmo-metabase.meeshogcp.in';

function mountNativeHeader(): {
  input: HTMLInputElement;
  searchButton: HTMLButtonElement;
  sourceWindow: Window;
} {
  const header = document.createElement('div');
  header.innerHTML = `
    <div class="search-wrap">
      <div><input placeholder="Search Waybill" value=""></div>
      <button type="button">Search</button>
    </div>
    <iframe src="${METABASE_ORIGIN}/embed/question/token"></iframe>
  `;
  document.body.appendChild(header);
  const input = header.querySelector('input') as HTMLInputElement;
  const searchButton = header.querySelector('button') as HTMLButtonElement;
  const iframe = header.querySelector('iframe') as HTMLIFrameElement;
  const fakeWindow = { postMessage: vi.fn() } as unknown as Window;
  Object.defineProperty(iframe, 'contentWindow', { value: fakeWindow, configurable: true });
  return { input, searchButton, sourceWindow: fakeWindow };
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('tracking/waybill native search bridge', () => {
  it('triggers native Search Waybill modal on Metabase message and posts close when native dialog closes', async () => {
    history.replaceState({}, '', '/captain/inventory/awb');
    const { input, searchButton, sourceWindow } = mountNativeHeader();

    let dialog: HTMLDivElement | undefined;
    searchButton.addEventListener('click', () => {
      expect(input.value).toBe('VL0086428064436');
      dialog = document.createElement('div');
      dialog.setAttribute('role', 'dialog');
      dialog.setAttribute('aria-modal', 'true');
      dialog.textContent = 'Waybill Number - VL0086428064436';
      document.body.appendChild(dialog);
    });

    const overlay = createWaybillHistoryOverlay(document);

    try {
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: METABASE_ORIGIN,
          source: sourceWindow,
          data: {
            type: 'valmo:open-waybill-tracking',
            requestId: 'req-123',
            waybillNo: 'VL0086428064436',
          },
        }),
      );

      await vi.waitFor(() => {
        expect(dialog).toBeDefined();
      });
      await vi.waitFor(() => {
        expect(input.value).toBe('');
      });
      expect(sourceWindow.postMessage).not.toHaveBeenCalled();

      dialog?.remove();
      await vi.waitFor(() => {
        expect(sourceWindow.postMessage).toHaveBeenCalledWith(
          { type: 'valmo:waybill-tracking-closed', requestId: 'req-123' },
          METABASE_ORIGIN,
        );
      });
    } finally {
      overlay.dispose();
    }
  });

  it('ignores untrusted origins and non-target routes', () => {
    history.replaceState({}, '', '/captain/tracking');
    const { searchButton, sourceWindow } = mountNativeHeader();
    const clickSpy = vi.fn();
    searchButton.addEventListener('click', clickSpy);

    const overlay = createWaybillHistoryOverlay(document);
    try {
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: METABASE_ORIGIN,
          source: sourceWindow,
          data: {
            type: 'valmo:open-waybill-tracking',
            requestId: 'req-1',
            waybillNo: 'VL0086428064436',
          },
        }),
      );
      expect(clickSpy).not.toHaveBeenCalled();

      history.replaceState({}, '', '/captain/rto/waybill');
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: 'https://evil.example',
          source: sourceWindow,
          data: {
            type: 'valmo:open-waybill-tracking',
            requestId: 'req-2',
            waybillNo: 'VL0086428064436',
          },
        }),
      );
      expect(clickSpy).not.toHaveBeenCalled();
    } finally {
      overlay.dispose();
    }
  });
});
