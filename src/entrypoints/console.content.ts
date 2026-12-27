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
import {
  auditFailure,
  parseLocationIdFromAuditCode,
  parseLocationIdFromCheckUrl,
  type AuditOutcome,
} from '../models/inventory/audit';
import { createAuditApi } from '../repositories/inventory/audit';
import { createAuditController } from '../services/inventory/audit';
import { createInventoryAuditToast, createInventoryAuditView } from '../views/inventory/audit';
import { createWaybillHistoryOverlay } from '../views/tracking/waybill';
import '../views/inventory/audit.css';
import '../views/pod/drs-closure.css';
import '../views/trips/inbound-trips.css';

const logger = pino({ name: 'valmo-rvp-shipment-print-label' });
const dispatchLogger = pino({ name: 'valmo-inbound-trips-dispatch' });
const auditLogger = pino({ name: 'valmo-inventory-audit' });

function fetchMetabaseCardViaBackground(
  token: string,
  signal: AbortSignal,
): Promise<AuditOutcome<readonly string[]>> {
  if (signal.aborted) return Promise.resolve(auditFailure('route-disposed'));
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(
      { type: 'valmo-audit-fetch-metabase-card', token },
      (response: unknown) => {
        if (signal.aborted) {
          resolve(auditFailure('route-disposed'));
          return;
        }
        if (chrome.runtime.lastError || !isAuditOutcome(response)) {
          resolve(auditFailure('network'));
          return;
        }
        resolve(response);
      },
    );
  });
}

function isAuditOutcome(value: unknown): value is AuditOutcome<readonly string[]> {
  if (typeof value !== 'object' || value === null) return false;
  return 'success' in value && typeof value.success === 'boolean';
}

function resolveConsoleLocationId(): number | undefined {
  const resources = performance.getEntriesByType('resource');
  for (let index = resources.length - 1; index >= 0; index -= 1) {
    const entry = resources[index];
    if (!entry) continue;
    const fromUrl = parseLocationIdFromCheckUrl(entry.name);
    if (fromUrl !== undefined) return fromUrl;
  }

  const bodyText = document.body?.textContent ?? '';
  return parseLocationIdFromAuditCode(bodyText);
}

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

    const auditApi = createAuditApi({
      origin: location.origin,
      fetch: window.fetch.bind(window),
      scheduler,
      fetchMetabaseCard: fetchMetabaseCardViaBackground,
    });
    const auditController = createAuditController({
      api: auditApi,
      scheduler,
    });
    const auditToast = createInventoryAuditToast(document, scheduler);
    const auditView = createInventoryAuditView(document, {
      controller: auditController,
      resolveLocationId: resolveConsoleLocationId,
      notify(reason) {
        if (reason === 'route-disposed') return;
        auditLogger.warn({ reason }, 'Inventory auto-audit stopped: %s', reason);
        auditToast.notify(reason);
      },
      clearError: auditToast.clear,
    });
    ctx.addEventListener(window, 'wxt:locationchange', auditView.refresh);
    ctx.onInvalidated(auditView.dispose);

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
