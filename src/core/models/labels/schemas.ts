// src/core/models/labels/schemas.ts
import { z } from 'zod';

export const LabelMetadataSchema = z.object({
  returnCode: z.string().nullable().optional(),
  customerId: z.number().nullable().optional(),
  waybillNo: z.string().trim().min(1),
  parentOrderId: z.string().nullable().optional(),
  packetId: z.string().nullable().optional(),
  shipperAddress: z.string().nullable().optional(),
  sellerName: z.string().nullable().optional(),
  sellerGst: z.string().nullable().optional(),
  sellerGST: z.string().nullable().optional(),
  consigneeName: z.string().nullable().optional(),
  consigneeAddress: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  desc: z.string().nullable().optional(),
  quantity: z.union([z.string(), z.number()]).nullable().optional(),
  employeeCode: z.string().nullable().optional(),
  orderValue: z.union([z.string(), z.number()]).nullable().optional(),
  consignmentAmount: z.union([z.string(), z.number()]).nullable().optional(),
  gst: z.union([z.string(), z.number()]).nullable().optional(),
  invoiceNumber: z.union([z.string(), z.number()]).nullable().optional(),
  bookingDate: z.union([z.string(), z.number()]).nullable().optional(),
}).passthrough();
