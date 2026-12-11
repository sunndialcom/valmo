export interface TrackingEvent {
  readonly eventTime?: number;
  readonly eventType: string;
  readonly userName?: string;
  readonly locationName?: string;
  readonly waybillNo?: string;
}

export interface TrackingDetails {
  readonly waybill: string;
  readonly events: readonly TrackingEvent[];
}
