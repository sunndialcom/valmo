import { CONFIG } from '~/core/config';
import { NetworkError } from '~/core/models/common/errors';
import { err, ok, type Result } from '~/core/models/common/result';
import type { HttpDispatcher, HttpRequestSpec, HttpResponse } from '~/core/ports/http-dispatcher';

export class FetchHttpDispatcher implements HttpDispatcher {
  public async send(request: HttpRequestSpec): Promise<Result<HttpResponse, NetworkError>> {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), CONFIG.requestTimeoutMs);
    try {
      const response = await fetch(request.url, {
        method: request.method,
        credentials: 'include',
        headers: { Accept: 'application/json, text/plain, */*' },
        body: request.body,
        signal: controller.signal,
      });
      const bodyText = await response.text();
      if (!response.ok) return err(new NetworkError(`Request failed with status ${response.status}`));
      return ok({ status: response.status, bodyText });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Request failed';
      return err(new NetworkError(message));
    } finally {
      window.clearTimeout(timeout);
    }
  }
}
