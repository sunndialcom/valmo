// src/entrypoints/metabase.content.ts
import { createMetabaseWaybillLinks } from '../views/metabase/waybill';
import '../views/metabase/waybill.css';

const CONSOLE_ORIGIN = 'https://console.valmo.in';

export default defineContentScript({
  matches: ['https://valmo-metabase.meeshogcp.in/*'],
  allFrames: true,
  runAt: 'document_idle',
  main(ctx) {
    if (window.self === window.top) return;
    if (!location.pathname.startsWith('/embed/question/')) return;
    const links = createMetabaseWaybillLinks(document, {
      consoleOrigin: CONSOLE_ORIGIN,
    });
    ctx.onInvalidated(links.dispose);
  },
});
