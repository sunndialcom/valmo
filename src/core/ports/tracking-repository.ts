import type { Result } from '~/core/models/common/result';
import type { TrackingDetails } from '~/core/models/tracking';

export interface TrackingRepository {
  get(waybill: string): Promise<Result<TrackingDetails, Error>>;
}
