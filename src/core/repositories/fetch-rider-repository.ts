import { z } from 'zod';
import { CONFIG } from '~/core/config';
import { err, ok, type Result } from '~/core/models/common/result';
import type { HttpDispatcher } from '~/core/ports/http-dispatcher';
import type { ClosureRider, RiderRepository } from '~/core/ports/rider-repository';

const ClosureRidersResponseSchema = z.object({
  userDetails: z.array(z.object({
    id: z.number().int().positive(),
    name: z.string().trim().min(1),
  }).passthrough()),
}).passthrough();

export class FetchRiderRepository implements RiderRepository {
  public constructor(private readonly http: HttpDispatcher) {}

  public async listClosureRiders(): Promise<Result<readonly ClosureRider[], Error>> {
    const response = await this.http.send({
      method: 'GET',
      url: `${CONFIG.origin}${CONFIG.endpoints.closureRiders}`,
    });
    if (!response.success) return err(response.error);

    try {
      const parsed = ClosureRidersResponseSchema.parse(
        JSON.parse(response.value.bodyText),
      );
      return ok(parsed.userDetails.map(({ id, name }) => ({ id, name })));
    } catch (error) {
      return err(error instanceof Error ? error : new Error('Invalid rider response.'));
    }
  }
}
