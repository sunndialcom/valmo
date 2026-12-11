import { z } from 'zod';
import {
  parseRvpShipmentPrintLabelRiderId,
  rvpShipmentPrintLabelFailure as fail,
  RvpShipmentPrintLabelAwbSchema,
  RvpShipmentPrintLabelLabelSchema,
  RvpShipmentPrintLabelRiderIdSchema,
  type RvpShipmentPrintLabelData,
  type RvpShipmentPrintLabelResult,
  type RvpShipmentPrintLabelRiderId,
  type RvpShipmentPrintLabelSelection,
  type RvpShipmentPrintLabelShipment,
} from '../../models/pod/drs-closure';
import type {
  RvpShipmentPrintLabelReads,
  RvpShipmentPrintLabelScheduler,
} from '../../ports/pod/drs-closure';

export const VALMO_CONSOLE_ORIGIN = 'https://console.valmo.in';
const API_ROOT = '/api/valmo-captain';
const REQUEST_TIMEOUT_MS = 12_000;
const DirectorySchema = z.object({
  userDetails: z.array(
    z.object({
      id: RvpShipmentPrintLabelRiderIdSchema,
      name: z.string().trim().min(1),
    }),
  ),
});
const OptionalText = z
  .string()
  .trim()
  .max(120)
  .nullish()
  .transform((value) => value || undefined);
const OptionalAwb = RvpShipmentPrintLabelAwbSchema.nullish();
const ShipmentSchema = z.object({
  waybillNumber: OptionalAwb,
  waybillNo: OptionalAwb,
  packetNumber: OptionalText,
});
const ClosureSchema = z.object({
  rvpConsignments: z.array(ShipmentSchema),
  rvpMissedConsignmentList: z.array(ShipmentSchema),
});
const MetadataSchema = z.object({
  waybillNo: RvpShipmentPrintLabelAwbSchema,
  packetId: OptionalText,
  orderId: OptionalText,
  parentOrderId: OptionalText,
  returnCode: OptionalText,
  sellerName: z.string(),
  shipperAddress: z.string(),
});
const normalizeName = (name: string): string => name.trim().replace(/\s+/g, ' ').toLowerCase();

interface RvpShipmentPrintLabelApiOptions {
  readonly origin: string;
  readonly fetch: typeof fetch;
  readonly scheduler: RvpShipmentPrintLabelScheduler;
}

/** Creates same-origin, GET-only adapters for the three observed Console routes. */
export function createRvpShipmentPrintLabelReads(
  options: RvpShipmentPrintLabelApiOptions,
): RvpShipmentPrintLabelReads {
  return {
    resolve: (selection, signal) => resolveRider(options, selection, signal),
    shipments: async (rider, signal) => {
      const id = parseRvpShipmentPrintLabelRiderId(rider.value);
      if (!id.success) return id;
      const reply = await readJson(
        options,
        `/lm/v1/closure/user/${encodeURIComponent(id.value.value)}`,
        signal,
        ClosureSchema,
      );
      return reply.success
        ? mergeShipments([...reply.value.rvpConsignments, ...reply.value.rvpMissedConsignmentList])
        : reply;
    },
    metadata: async (shipment, signal) => {
      const awb = RvpShipmentPrintLabelAwbSchema.safeParse(shipment.waybillNo);
      if (!awb.success) return fail('invalid-response');
      const path = `/lm/pickup/manage/waybill/${encodeURIComponent(awb.data)}/print`;
      const reply = await readJson(options, path, signal, MetadataSchema);
      return reply.success ? mapMetadata(shipment, reply.value) : reply;
    },
  };
}

async function resolveRider(
  options: RvpShipmentPrintLabelApiOptions,
  selection: RvpShipmentPrintLabelSelection,
  signal: AbortSignal,
): Promise<RvpShipmentPrintLabelResult<RvpShipmentPrintLabelRiderId>> {
  if (selection.kind === 'id') return parseRvpShipmentPrintLabelRiderId(selection.id);
  const name = normalizeName(selection.name);
  if (!name) return fail('missing-selection');
  const reply = await readJson(
    options,
    '/fefmlm/riders?source=drsClosure',
    signal,
    DirectorySchema,
  );
  if (!reply.success) return reply;
  const ids = new Set(
    reply.value.userDetails
      .filter((rider) => normalizeName(rider.name) === name)
      .map((rider) => rider.id),
  );
  if (ids.size > 1) return fail('ambiguous-selection');
  const [id] = ids;
  return id === undefined ? fail('missing-selection') : parseRvpShipmentPrintLabelRiderId(id);
}

function mergeShipments(
  rows: readonly z.output<typeof ShipmentSchema>[],
): RvpShipmentPrintLabelResult<readonly RvpShipmentPrintLabelShipment[]> {
  const byAwb = new Map<string, RvpShipmentPrintLabelShipment>();
  const byPacket = new Map<string, string>();
  for (const row of rows) {
    const waybillNo = (row.waybillNumber ?? row.waybillNo)?.toUpperCase();
    if (!waybillNo) return fail('invalid-response');
    if (
      row.waybillNumber &&
      row.waybillNo &&
      row.waybillNumber.toUpperCase() !== row.waybillNo.toUpperCase()
    )
      return fail('identity-conflict');
    const previous = byAwb.get(waybillNo)?.packetId;
    const packetId = row.packetNumber?.toUpperCase() ?? previous;
    const assigned = packetId === undefined ? undefined : byPacket.get(packetId);
    if ((previous && packetId !== previous) || (assigned && assigned !== waybillNo))
      return fail('identity-conflict');
    if (packetId) byPacket.set(packetId, waybillNo);
    byAwb.set(waybillNo, { waybillNo, packetId });
  }
  return { success: true, value: [...byAwb.values()] };
}

function mapMetadata(
  shipment: RvpShipmentPrintLabelShipment,
  wire: z.output<typeof MetadataSchema>,
): RvpShipmentPrintLabelResult<RvpShipmentPrintLabelData> {
  if (wire.waybillNo.toUpperCase() !== shipment.waybillNo.toUpperCase())
    return fail('identity-conflict');
  if (
    shipment.packetId &&
    wire.packetId &&
    shipment.packetId.toUpperCase() !== wire.packetId.toUpperCase()
  )
    return fail('identity-conflict');
  const parsed = RvpShipmentPrintLabelLabelSchema.safeParse({
    ...wire,
    orderId: wire.orderId ?? wire.parentOrderId,
    packetId: wire.packetId ?? shipment.packetId,
  });
  return parsed.success ? { success: true, value: parsed.data } : fail('metadata-unavailable');
}

async function readJson<Value>(
  options: RvpShipmentPrintLabelApiOptions,
  path: string,
  signal: AbortSignal,
  schema: z.ZodType<Value, z.ZodTypeDef, unknown>,
): Promise<RvpShipmentPrintLabelResult<Value>> {
  if (options.origin !== VALMO_CONSOLE_ORIGIN) return fail('unauthorized');
  if (signal.aborted) return fail('route-disposed');
  const request = new AbortController();
  const abort = (): void => request.abort();
  signal.addEventListener('abort', abort, { once: true });
  const cancel = options.scheduler.schedule(abort, REQUEST_TIMEOUT_MS);
  try {
    const response = await options.fetch(new URL(API_ROOT + path, options.origin), {
      method: 'GET',
      credentials: 'include',
      redirect: 'manual',
      signal: request.signal,
      headers: { Accept: 'application/json' },
    });
    return await parseResponse(response, schema);
  } catch {
    return fail(signal.aborted ? 'route-disposed' : request.signal.aborted ? 'timeout' : 'network');
  } finally {
    cancel();
    signal.removeEventListener('abort', abort);
  }
}

async function parseResponse<Value>(
  response: Response,
  schema: z.ZodType<Value, z.ZodTypeDef, unknown>,
): Promise<RvpShipmentPrintLabelResult<Value>> {
  if (
    response.type === 'opaqueredirect' ||
    response.redirected ||
    (response.status >= 300 && response.status < 400) ||
    [401, 403].includes(response.status)
  )
    return fail('unauthorized');
  if (response.status === 429) return fail('rate-limited');
  if (!response.ok) return fail('network');
  try {
    const body: unknown = await response.json();
    const parsed = schema.safeParse(body);
    return parsed.success ? { success: true, value: parsed.data } : fail('invalid-response');
  } catch (error) {
    if (error instanceof SyntaxError) return fail('invalid-response');
    throw error;
  }
}
