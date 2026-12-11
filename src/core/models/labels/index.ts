export interface LabelMetadata {
  readonly returnCode?: string | null;
  readonly customerId?: number | null;
  readonly waybillNo: string;
  readonly parentOrderId?: string | null;
  readonly packetId?: string | null;
  readonly shipperAddress?: string | null;
  readonly sellerName?: string | null;
  readonly sellerGST?: string | null;
  readonly consigneeName?: string | null;
  readonly consigneeAddress?: string | null;
  readonly invoiceNumber?: string | null;
  readonly bookingDate?: string | number | null;
}

export interface LabelFailure {
  readonly waybill: string;
  readonly reason: string;
}
