// src/core/models/closure/schemas.ts
import { z } from 'zod';

const OptionalText = z.string().optional();
const OptionalIdentity = z.union([z.string(), z.number()]).optional();

export const ClosureConsignmentSchema = z.object({
  waybillNo: OptionalText,
  waybill: OptionalText,
  waybillNumber: OptionalText,
  stableId: OptionalIdentity,
  id: OptionalIdentity,
  status: OptionalText,
  podStatus: OptionalText,
  customerId: z.number().optional(),
  customer: OptionalText,
  returnType: OptionalText,
  returnClassification: OptionalText,
  scanState: OptionalText,
  order: z.number().int().nonnegative().optional(),
  rowIdentity: OptionalText,
}).passthrough();

export const ClosureWrapperSchema = z.object({
  consignment: ClosureConsignmentSchema.optional(),
  waybillNo: OptionalText,
  waybill: OptionalText,
  waybillNumber: OptionalText,
}).passthrough();

export const ClosureGroupSchema = z.object({
  groupId: OptionalIdentity,
  drsCode: OptionalText,
  drsId: OptionalIdentity,
  waybillCount: z.number().int().nonnegative().optional(),
  totalCount: z.number().int().nonnegative().optional(),
  consignments: z.array(ClosureWrapperSchema).optional(),
}).passthrough();

export const ClosureResponseSchema = z.object({
  deliveryRunSheetResponseList: z.array(ClosureGroupSchema).default([]),
  expectedCount: z.number().int().nonnegative().optional(),
  expectedRvpCount: z.number().int().nonnegative().optional(),
  totalCount: z.number().int().nonnegative().optional(),
  pendingConsignments: z.number().int().nonnegative().optional(),
}).passthrough();
