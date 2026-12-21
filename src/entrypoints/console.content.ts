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
import { createExceptionsScanFocus } from '../views/inventory/exceptions';
import { createWaybillHistoryOverlay } from '../views/tracking/waybill';
import '../views/pod/drs-closure.css';

const logger = pino({ name: 'valmo-rvp-shipment-print-label' });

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
  },
});
