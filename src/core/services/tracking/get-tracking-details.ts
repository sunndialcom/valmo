import type { Result } from '~/core/models/common/result';
import type { TrackingDetails } from '~/core/models/tracking';
import type { TrackingRepository } from '~/core/ports/tracking-repository';

export const getTrackingDetails = (
  waybill: string,
  repository: TrackingRepository,
): Promise<Result<TrackingDetails, Error>> => repository.get(waybill);
