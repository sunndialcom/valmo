// src/entrypoints/drs-closure.content.ts
import { initializeDrsClosureView } from '~/core/views/drs-closure-view';
import { watchRoute } from '~/core/views/route-runtime';

export default defineContentScript({
  matches: ['https://console.valmo.in/*'],
  runAt: 'document_idle',
  main() {
    watchRoute(document, '/captain/pod/drs-closure', () => initializeDrsClosureView(document));
  },
});
