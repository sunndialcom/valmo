// src/core/views/inventory-view.ts
import { FetchHttpDispatcher } from '~/core/repositories/fetch-http-dispatcher';
import { FetchTrackingRepository } from '~/core/repositories/fetch-tracking-repository';
import { TrackingModal } from '~/core/components/tracking-modal';

const WAYBILL_PATTERN = /^VL[A-Z0-9]{8,}$/i;

export const initializeInventoryView = (document: Document): (() => void) => {
  const modal = new TrackingModal(document);
  const repository = new FetchTrackingRepository(new FetchHttpDispatcher());
  const onMessage = (event: MessageEvent<unknown>): void => {
    if (event.origin !== 'https://valmo-metabase.meeshogcp.in') return;
    if (!event.data || typeof event.data !== 'object') return;
    const data = event.data as { source?: unknown; type?: unknown; waybill?: unknown };
    if (data.source !== 'valmo-extension' || data.type !== 'track-waybill') return;
    if (typeof data.waybill !== 'string' || !WAYBILL_PATTERN.test(data.waybill)) return;
    const waybill = data.waybill;
    modal.showLoading(waybill);
    void repository.get(waybill).then((result) => {
      if (result.success) modal.show(result.value);
      else modal.showError(result.error.message);
    });
  };
  window.addEventListener('message', onMessage);
  return () => { window.removeEventListener('message', onMessage); modal.close(); };
};

