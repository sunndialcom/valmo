// src/core/config/index.ts
export const CONFIG = {
  origin: 'https://console.valmo.in',
  routes: {
    closure: '/captain/pod/drs-closure',
    inventory: '/captain/inventory/awb',
  },
  endpoints: {
    closure: '/api/valmo-captain/lm/v1/closure/user',
    closureRiders: '/api/valmo-captain/fefmlm/riders?source=drsClosure',
    label: '/api/valmo-captain/lm/pickup/manage/waybill',
    tracking: '/api/valmo-captain/tracking/consignment/v1',
  },
  requestTimeoutMs: 15_000,
  rootAttribute: 'data-valmo-extension',
} as const;
