import type { Result } from '~/core/models/common/result';
import type { NetworkError } from '~/core/models/common/errors';

export type HttpMethod = 'GET' | 'POST';

export interface HttpRequestSpec {
  readonly url: string;
  readonly method: HttpMethod;
  readonly body?: string;
}

export interface HttpResponse {
  readonly status: number;
  readonly bodyText: string;
}

export interface HttpDispatcher {
  send(request: HttpRequestSpec): Promise<Result<HttpResponse, NetworkError>>;
}
