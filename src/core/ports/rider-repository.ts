import type { Result } from '~/core/models/common/result';

export interface ClosureRider {
  readonly id: number;
  readonly name: string;
}

export interface RiderRepository {
  listClosureRiders(): Promise<Result<readonly ClosureRider[], Error>>;
}
