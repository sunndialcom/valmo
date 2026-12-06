// src/core/views/drs-closure-view.ts
import { FetchHttpDispatcher } from '~/core/repositories/fetch-http-dispatcher';
import { FetchClosureRepository } from '~/core/repositories/fetch-closure-repository';
import { FetchRiderRepository } from '~/core/repositories/fetch-rider-repository';
import { DomFrontendLabelPrinter } from '~/core/repositories/frontend-label-printer';
import { captureRvpLabels } from '~/core/services/closure/print-rvp-labels';
import {
  enumerateRvpPickups,
  extractDomPickupObservations,
} from '~/core/services/closure/enumerate-rvp-pickups';
import {
  attachPrintLabelButton,
  shouldShowPrintLabelButton,
} from '~/core/services/closure/use-closure-actions';
import { ErrorToast } from '~/core/components/error-toast';
import { mountPrintSurface, printCurrentPage } from '~/core/repositories/browser-print-window';
import type { PrintLabelButtonController } from '~/core/components/print-label-button';
import type { FrontendLabelPrinter } from '~/core/ports/frontend-label-printer';
import type { RiderRepository } from '~/core/ports/rider-repository';
import { resolveSelectedRider } from '~/core/services/closure/resolve-selected-rider';
import type { ClosureData } from '~/core/models/closure';
import type { Result } from '~/core/models/common/result';

export interface DrsClosureViewDependencies {
  readonly closureRepository: {
    get(userId: string): Promise<Result<ClosureData, Error>>;
  };
  readonly nativePrinter: FrontendLabelPrinter;
  readonly riderRepository: RiderRepository;
}

export const initializeDrsClosureView = (
  document: Document,
  dependencies?: DrsClosureViewDependencies,
): (() => void) => {
  const toast = new ErrorToast(document);
  const http = new FetchHttpDispatcher();
  const closureRepository = dependencies?.closureRepository
    ?? new FetchClosureRepository(http);
  const nativePrinter = dependencies?.nativePrinter
    ?? new DomFrontendLabelPrinter();
  const riderRepository = dependencies?.riderRepository
    ?? new FetchRiderRepository(http);
  let controller: PrintLabelButtonController | undefined;
  let busy = false;

  const extractSelectedRiderName = (): string => {
    const riderInput = [...document.querySelectorAll<HTMLInputElement>(
      'input[placeholder="Select Delivery Executive"]',
    )].find((input) => {
      const value = input.value.trim().toLowerCase();
      return value !== 'scan rvp shipments' && value !== 'scan undel shipments';
    });
    return riderInput?.value.trim() ?? '';
  };

  const runPrint = async (): Promise<void> => {
    if (!controller || busy) return;
    busy = true;
    controller.setBusy(true);
    try {
      const riderName = extractSelectedRiderName();
      const riders = await riderRepository.listClosureRiders();
      if (!riders.success) {
        toast.show('Error', 'Unable to resolve the selected rider.');
        return;
      }
      const rider = resolveSelectedRider(riderName, riders.value);
      if (rider.status === 'not-found') {
        toast.show('Error', 'Select a rider before printing labels.');
        return;
      }
      if (rider.status === 'ambiguous') {
        toast.show('Error', 'The selected rider name is ambiguous. Select a rider again.');
        return;
      }
      const closure = await closureRepository.get(rider.userId);
      if (!closure.success) {
        toast.show('Error', 'Unable to load the selected rider closure.');
        return;
      }
      const domObservations = extractDomPickupObservations(document);
      const enumeration = enumerateRvpPickups(
        closure.value.consignments,
        closure.value.expectedCount === closure.value.consignments.length
          ? []
          : domObservations,
        closure.value.expectedCount,
      );
      if (enumeration.pickups.length === 0) {
        toast.show('Error', 'No RVP shipments were found in this closure.');
        return;
      }
      if (!enumeration.complete) {
        toast.show(
          'Error',
          `Pickup count is incomplete: found ${enumeration.pickups.length}.`,
        );
        return;
      }
      const result = await captureRvpLabels(document, enumeration.pickups, nativePrinter);
      if (!result.success) {
        const failures = result.error
          .map((item) => `${item.waybillNo}: ${item.reason}`)
          .join('; ');
        toast.show('Error', `Unable to capture labels. ${failures}`);
        return;
      }
      const surface = mountPrintSurface(document, {
        html: result.value.html,
        styles: result.value.styles,
      });
      printCurrentPage(surface);
    } catch (error) {
      toast.show('Error', error instanceof Error ? error.message : 'Unable to print labels.');
    } finally {
      busy = false;
      controller?.setBusy(false);
    }
  };

  const attach = (): void => {
    if (!shouldShowPrintLabelButton(document)) {
      controller?.dispose();
      controller = undefined;
      return;
    }
    if (controller?.element.isConnected) return;
    controller?.dispose();
    controller = attachPrintLabelButton(document, () => { void runPrint(); });
  };
  let syncScheduled = false;
  const scheduleAttach = (): void => {
    if (syncScheduled) return;
    syncScheduled = true;
    document.defaultView?.queueMicrotask(() => {
      syncScheduled = false;
      attach();
    });
  };
  const observer = new MutationObserver(scheduleAttach);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  attach();
  return () => {
    observer.disconnect();
    controller?.dispose();
    toast.hide();
  };
};

