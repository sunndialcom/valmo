// src/core/models/closure/index.ts
export interface ClosureConsignment {
  readonly waybillNo?: string;
  readonly stableId?: string | number;
  readonly status?: string;
  readonly podStatus?: string;
  readonly customerId?: number;
  readonly customer?: string;
  readonly returnType?: string;
  readonly scanState?: string;
  readonly order?: number;
  readonly rowIdentity?: string;
  readonly groupId?: string | number;
  readonly drsCode?: string;
  readonly drsId?: string | number;
}

export interface ClosureGroup {
  readonly groupId?: string | number;
  readonly drsCode?: string;
  readonly drsId?: string | number;
  readonly order: number;
  readonly consignments: readonly ClosureConsignment[];
}

export interface ClosureData {
  readonly consignments: readonly ClosureConsignment[];
  readonly groups: readonly ClosureGroup[];
  readonly expectedCount?: number;
  readonly expectedRvpCount?: number;
  readonly totalCount?: number;
  readonly pendingConsignments?: number;
}
