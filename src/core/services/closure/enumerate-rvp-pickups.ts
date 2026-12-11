// src/core/services/closure/enumerate-rvp-pickups.ts
import type { ClosureConsignment } from '~/core/models/closure';
import { classifyRvp, type RvpRejectionReason } from './classify-rvp';

export interface PickupObservation {
  readonly waybillNo?: string | null;
  readonly returnType?: string | null;
  readonly stableId?: string | number | null;
  readonly rowIdentity?: string | null;
  readonly source: 'closure' | 'dom';
  readonly order: number;
}

export interface RvpPickup {
  readonly waybillNo: string;
  readonly returnType?: string;
  readonly stableId?: string | number;
  readonly rowIdentity?: string;
  readonly source: 'closure' | 'dom';
  readonly order: number;
}

export interface PickupRejection {
  readonly waybillNo?: string | null;
  readonly source: PickupObservation['source'];
  readonly reason: RvpRejectionReason;
}

export interface PickupEnumerationDiagnostics {
  readonly closureCount: number;
  readonly domCount: number;
  readonly duplicateCount: number;
  readonly rejectedCount: number;
  readonly rejections: readonly PickupRejection[];
  readonly expectedCount?: number;
  readonly finalCount: number;
  readonly missingCount: number;
}

export interface PickupEnumeration {
  readonly pickups: readonly RvpPickup[];
  readonly diagnostics: PickupEnumerationDiagnostics;
  readonly complete: boolean;
}

const rowSelectors = [
  '[data-waybill]',
  'tr',
  '[role="row"]',
].join(', ');

const normalizeText = (value: string | null | undefined): string =>
  value?.replace(/\s+/g, ' ').trim() ?? '';

const extractWaybill = (row: HTMLElement): string | undefined => {
  const explicit = row.dataset.waybill
    ?? row.getAttribute('data-waybill-no')
    ?? row.getAttribute('aria-label')
    ?? row.querySelector<HTMLElement>('[data-waybill]')?.dataset.waybill;
  if (explicit) return explicit;
  const cell = [...row.querySelectorAll<HTMLElement>('td, [role="cell"]')]
    .map((element) => normalizeText(element.textContent))
    .find((value) => /\b[A-Z]{2,4}[A-Z0-9-]{3,}\b/i.test(value));
  return cell;
};

const extractReturnType = (row: HTMLElement): string | undefined =>
  row.dataset.returnType
    ?? row.getAttribute('data-return-classification')
    ?? [...row.querySelectorAll<HTMLElement>('[data-return-type], td, [role="cell"]')]
      .map((element) => normalizeText(element.dataset.returnType ?? element.textContent))
      .find((value) => /\b(?:RVP|RETURN|RTO|RTS)\b/i.test(value));

export const extractDomPickupObservations = (
  document: Document,
): readonly PickupObservation[] => [...document.querySelectorAll<HTMLElement>(rowSelectors)]
  .map((row, order) => ({
    waybillNo: extractWaybill(row),
    returnType: extractReturnType(row),
    stableId: row.dataset.consignmentId ?? row.dataset.id,
    rowIdentity: row.dataset.rowId ?? row.dataset.waybill,
    source: 'dom' as const,
    order,
  }));

const observationFromConsignment = (
  consignment: ClosureConsignment,
  order: number,
): PickupObservation => ({
  waybillNo: consignment.waybillNo,
  returnType: consignment.returnType,
  stableId: consignment.stableId,
  rowIdentity: consignment.rowIdentity,
  source: 'closure',
  order: consignment.order ?? order,
});

const quality = (candidate: PickupObservation): number =>
  Number(Boolean(candidate.returnType))
  + Number(candidate.stableId !== undefined && candidate.stableId !== null)
  + Number(Boolean(candidate.rowIdentity));

export const enumerateRvpPickups = (
  consignments: readonly ClosureConsignment[],
  domObservations: readonly PickupObservation[] = [],
  expectedCount?: number,
): PickupEnumeration => {
  const observations = [
    ...consignments.map(observationFromConsignment),
    ...domObservations,
  ];
  const merged = new Map<string, {
    observation: PickupObservation;
    quality: number;
    firstOrder: number;
  }>();
  const rejections: PickupRejection[] = [];
  let duplicateCount = 0;

  for (const [observationIndex, observation] of observations.entries()) {
    const classification = classifyRvp({
      waybillNo: observation.waybillNo ?? '',
      returnType: observation.returnType ?? undefined,
    });
    if (!classification.eligible) {
      rejections.push({
        waybillNo: observation.waybillNo,
        source: observation.source,
        reason: classification.reason ?? 'malformed-waybill',
      });
      continue;
    }
    const candidate = {
      observation,
      quality: quality(observation),
      firstOrder: observationIndex,
    };
    const existing = merged.get(classification.normalizedWaybill);
    if (!existing) {
      merged.set(classification.normalizedWaybill, candidate);
      continue;
    }
    duplicateCount += 1;
    if (candidate.quality > existing.quality) {
      merged.set(classification.normalizedWaybill, {
        ...candidate,
        firstOrder: existing.firstOrder,
      });
    }
  }

  const pickups = [...merged.entries()]
    .sort(([, left], [, right]) => left.firstOrder - right.firstOrder)
    .map(([waybillNo, candidate]) => ({
      waybillNo,
      returnType: candidate.observation.returnType?.trim().toUpperCase() || undefined,
      stableId: candidate.observation.stableId ?? undefined,
      rowIdentity: candidate.observation.rowIdentity ?? undefined,
      source: candidate.observation.source,
      order: candidate.observation.order,
    }));
  const missingCount = expectedCount === undefined
    ? 0
    : Math.max(0, expectedCount - pickups.length);

  return {
    pickups,
    complete: expectedCount === undefined || pickups.length === expectedCount,
    diagnostics: {
      closureCount: consignments.length,
      domCount: domObservations.length,
      duplicateCount,
      rejectedCount: rejections.length,
      rejections,
      expectedCount,
      finalCount: pickups.length,
      missingCount,
    },
  };
};
