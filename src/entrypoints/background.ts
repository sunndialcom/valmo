// src/entrypoints/background.ts
import { z } from 'zod';
import {
  METABASE_ORIGIN,
  auditFailure as fail,
  extractWaybillsFromMetabasePayload,
  type AuditFailureCode,
  type AuditOutcome,
} from '../models/inventory/audit';

const CONSOLE_ORIGIN = 'https://console.valmo.in';
const MESSAGE_TYPE = 'valmo-audit-fetch-metabase-card';

const FetchCardRequestSchema = z.object({
  type: z.literal(MESSAGE_TYPE),
  token: z.string().trim().min(1).max(2048),
});

export type MetabaseCardFetchMessage = z.infer<typeof FetchCardRequestSchema>;

export default defineBackground(() => {
  chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
    const parsed = FetchCardRequestSchema.safeParse(message);
    if (!parsed.success) return false;

    if (!isAuthorizedSender(sender)) {
      sendResponse(fail('unauthorized'));
      return false;
    }

    void fetchMetabaseCard(parsed.data.token).then(sendResponse);
    return true;
  });
});

function isAuthorizedSender(sender: chrome.runtime.MessageSender): boolean {
  if (sender.id !== chrome.runtime.id) return false;
  const senderUrl = sender.url ?? sender.tab?.url;
  if (!senderUrl) return false;
  try {
    return new URL(senderUrl).origin === CONSOLE_ORIGIN;
  } catch {
    return false;
  }
}

async function fetchMetabaseCard(token: string): Promise<AuditOutcome<readonly string[]>> {
  const url = new URL(`/api/embed/card/${encodeURIComponent(token)}/query/json`, METABASE_ORIGIN);
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      credentials: 'omit',
      redirect: 'manual',
    });
    const statusFailure = checkCardStatus(response);
    if (statusFailure) return fail(statusFailure);
    const raw: unknown = await response.json();
    const waybills = extractWaybillsFromMetabasePayload(raw);
    return waybills ? { success: true, value: waybills } : fail('invalid-response');
  } catch {
    return fail('network');
  }
}

function checkCardStatus(response: Response): AuditFailureCode | undefined {
  if (
    response.type === 'opaqueredirect' ||
    response.redirected ||
    (response.status >= 300 && response.status < 400) ||
    response.status === 401 ||
    response.status === 403
  ) {
    return 'unauthorized';
  }
  if (response.status === 429) return 'rate-limited';
  if (!response.ok) return 'network';
  return undefined;
}
