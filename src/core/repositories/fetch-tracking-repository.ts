// src/core/repositories/fetch-tracking-repository.ts
import { CONFIG } from '~/core/config';
import { err, ok, type Result } from '~/core/models/common/result';
import type { TrackingDetails, TrackingEvent } from '~/core/models/tracking';
import { TrackingResponseSchema } from '~/core/models/tracking/schemas';
import type { HttpDispatcher } from '~/core/ports/http-dispatcher';
import type { TrackingRepository } from '~/core/ports/tracking-repository';

export class FetchTrackingRepository implements TrackingRepository {
  public constructor(private readonly http: HttpDispatcher) {}

  public async get(waybill: string): Promise<Result<TrackingDetails, Error>> {
    const response = await this.http.send({
      method: 'GET',
      url: `${CONFIG.origin}${CONFIG.endpoints.tracking}/${encodeURIComponent(waybill)}`,
    });
    if (!response.success) return err(response.error);
    try {
      const parsed = TrackingResponseSchema.parse(JSON.parse(response.value.bodyText));
      const events: TrackingEvent[] = parsed.response.tracking.map((event) => ({
        eventTime: event.eventTime,
        eventType: event.eventType,
        userName: event.user?.name,
        locationName: event.data?.location_name,
        waybillNo: event.data?.waybillNo,
      }));
      return ok({ waybill, events });
    } catch (error) {
      return err(error instanceof Error ? error : new Error('Invalid tracking response.'));
    }
  }
}

