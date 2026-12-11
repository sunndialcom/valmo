// src/core/repositories/fetch-closure-repository.ts
import { CONFIG } from '~/core/config';
import { err, ok, type Result } from '~/core/models/common/result';
import { ClosureResponseSchema } from '~/core/models/closure/schemas';
import type { ClosureData } from '~/core/models/closure';
import type { HttpDispatcher } from '~/core/ports/http-dispatcher';

const asText = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

const asIdentity = (value: unknown): string | number | undefined =>
  typeof value === 'string' || typeof value === 'number' ? value : undefined;

const asNumber = (value: unknown): number | undefined =>
  typeof value === 'number' ? value : undefined;

export class FetchClosureRepository {
  public constructor(private readonly http: HttpDispatcher) {}

  public async get(userId: string): Promise<Result<ClosureData, Error>> {
    const response = await this.http.send({
      method: 'GET',
      url: `${CONFIG.origin}${CONFIG.endpoints.closure}/${encodeURIComponent(userId)}`,
    });
    if (!response.success) return err(response.error);

    try {
      const parsed = ClosureResponseSchema.parse(JSON.parse(response.value.bodyText));
      const groups = parsed.deliveryRunSheetResponseList.map((group, groupOrder) => ({
        groupId: group.groupId,
        drsCode: group.drsCode,
        drsId: group.drsId,
        order: groupOrder,
        consignments: (group.consignments ?? []).map((item, order) => {
          const consignment = item.consignment ?? item;
          const waybillNo = asText(consignment.waybillNo)
            ?? asText(consignment.waybill)
            ?? asText(consignment.waybillNumber);
          const stableId = asIdentity(consignment.stableId)
            ?? asIdentity(consignment.id);
          const returnType = asText(consignment.returnType)
            ?? asText(consignment.returnClassification);
          return {
            waybillNo,
            stableId,
            status: asText(consignment.status),
            podStatus: asText(consignment.podStatus),
            customerId: asNumber(consignment.customerId),
            customer: asText(consignment.customer),
            returnType,
            scanState: asText(consignment.scanState),
            groupId: group.groupId,
            drsCode: group.drsCode,
            drsId: group.drsId,
            order,
            rowIdentity: asText(consignment.rowIdentity)
              ?? String(stableId ?? waybillNo ?? `${groupOrder}-${order}`),
          };
        }),
      }));
      const consignments = groups.flatMap((group) => group.consignments);
      const expectedCount = parsed.expectedRvpCount
        ?? parsed.expectedCount
        ?? parsed.totalCount
        ?? parsed.pendingConsignments;
      return ok({
        consignments,
        groups,
        expectedCount,
        expectedRvpCount: parsed.expectedRvpCount,
        totalCount: parsed.totalCount,
        pendingConsignments: parsed.pendingConsignments,
      });
    } catch (error) {
      return err(error instanceof Error ? error : new Error('Invalid closure response.'));
    }
  }
}
