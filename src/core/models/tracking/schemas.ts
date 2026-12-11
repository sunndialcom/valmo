// src/core/models/tracking/schemas.ts
import { z } from 'zod';

export interface ParsedTrackingEvent {
  readonly eventTime?: number;
  readonly eventType: string;
  readonly user?: { readonly name?: string };
  readonly data?: { readonly waybillNo?: string; readonly location_name?: string };
}

const TrackingEventSchema = z.object({
  eventTime: z.number().optional(),
  eventType: z.string(),
  user: z.object({ name: z.string().optional() }).optional(),
  data: z.object({
    waybillNo: z.string().optional(),
    location_name: z.string().optional(),
  }).passthrough().optional(),
}).passthrough();

export const TrackingResponseSchema = z.object({
  status: z.object({ code: z.number(), message: z.string() }).passthrough(),
  response: z.object({ tracking: z.array(TrackingEventSchema) }).passthrough(),
}).passthrough();

