// src/entrypoints/inventory.content.ts
import { initializeInventoryView } from '~/core/views/inventory-view';
import { watchRoute } from '~/core/views/route-runtime';

export default defineContentScript({
  matches: ['https://console.valmo.in/*'],
  runAt: 'document_idle',
  main() {
    watchRoute(document, '/captain/inventory/awb', () => initializeInventoryView(document));
  },
});
