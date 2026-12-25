// src/entrypoints/console.content.ts
import pino from 'pino';
import type { RvpShipmentPrintLabelScheduler } from '../ports/pod/drs-closure';
import { createRvpShipmentPrintLabelReads } from '../repositories/pod/drs-closure';
import {
  createRvpShipmentPrintLabelPreparation,
  renderRvpShipmentPrintLabels,
} from '../services/pod/drs-closure';
import {
  createRvpShipmentPrintLabelPrint,
  createRvpShipmentPrintLabelToast,
  rvpShipmentPrintLabel,
} from '../views/pod/drs-closure';
import { createInboundTripsDispatchApi } from '../repositories/trips/inbound-trips';
import { createInboundTripsDispatch } from '../services/trips/inbound-trips';
import {
  createInboundTripsDispatchToast,
  inboundTripsDispatchView,
} from '../views/trips/inbound-trips';
import { createExceptionsScanFocus } from '../views/inventory/exceptions';
import { createWaybillHistoryOverlay } from '../views/tracking/waybill';
import '../views/pod/drs-closure.css';
import '../views/trips/inbound-trips.css';

const logger = pino({ name: 'valmo-rvp-shipment-print-label' });
const dispatchLogger = pino({ name: 'valmo-inbound-trips-dispatch' });

export default defineContentScript({
  matches: ['https://console.valmo.in/*'],
  runAt: 'document_idle',
  main(ctx) {
    const scanFocus = createExceptionsScanFocus(document);
    ctx.addEventListener(window, 'wxt:locationchange', scanFocus.refresh);
    ctx.onInvalidated(scanFocus.dispose);

    const scheduler: RvpShipmentPrintLabelScheduler = {
      schedule(callback, delayMs) {
        const timer = window.setTimeout(callback, delayMs);
        return () => window.clearTimeout(timer);
      },
    };
    const reads = createRvpShipmentPrintLabelReads({
      origin: location.origin,
      fetch: window.fetch.bind(window),
      scheduler,
    });
    const toast = createRvpShipmentPrintLabelToast(document, scheduler);
    const view = rvpShipmentPrintLabel(document, {
      prepare: createRvpShipmentPrintLabelPreparation({
        reads,
        render: renderRvpShipmentPrintLabels,
        scheduler,
      }),
      print: createRvpShipmentPrintLabelPrint(document, scheduler),
      notify(reason) {
        if (reason === 'route-disposed') return;
        logger.info({ reason }, 'RVP print job stopped: %s', reason);
        toast.notify(reason);
      },
      clearError: toast.clear,
    });
    ctx.addEventListener(window, 'wxt:locationchange', view.refresh);
    ctx.onInvalidated(view.dispose);

    const waybillOverlay = createWaybillHistoryOverlay(document);
    ctx.addEventListener(window, 'wxt:locationchange', waybillOverlay.refresh);
    ctx.onInvalidated(waybillOverlay.dispose);

    const dispatchApi = createInboundTripsDispatchApi({
      origin: location.origin,
      fetch: window.fetch.bind(window),
      scheduler,
    });
    const dispatchToast = createInboundTripsDispatchToast(document, scheduler);
    const dispatchView = inboundTripsDispatchView(document, {
      execute: createInboundTripsDispatch({
        origin: location.origin,
        api: dispatchApi,
        clock: { now: () => Date.now() },
        scheduler,
      }),
      openTab: (url) => window.open(url, '_blank', 'noopener,noreferrer') !== null,
      notify(reason) {
        if (reason === 'route-disposed') return;
        dispatchLogger.info({ reason }, 'Inbound trip dispatch stopped: %s', reason);
        dispatchToast.notify(reason);
      },
      clearError: dispatchToast.clear,
    });
    ctx.addEventListener(window, 'wxt:locationchange', dispatchView.refresh);
    ctx.onInvalidated(dispatchView.dispose);
  },
});
