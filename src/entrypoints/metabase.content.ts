// src/entrypoints/metabase.content.ts
const WAYBILL_PATTERN = /\bVL[A-Z0-9]{8,}\b/i;
const CONSOLE_ORIGIN = 'https://console.valmo.in';
const ENHANCED_ATTRIBUTE = 'data-valmo-tracking-attached';

const extractWaybill = (element: HTMLElement): string | undefined => {
  const match = element.textContent?.match(WAYBILL_PATTERN);
  return match?.[0];
};

const announceWaybill = (waybill: string): void => {
  window.parent.postMessage({ source: 'valmo-extension', type: 'track-waybill', waybill }, CONSOLE_ORIGIN);
};

const enhanceElement = (element: HTMLElement): void => {
  if (element.hasAttribute(ENHANCED_ATTRIBUTE)) return;
  const waybill = extractWaybill(element);
  if (!waybill) return;
  element.setAttribute(ENHANCED_ATTRIBUTE, 'true');
  element.setAttribute('role', 'button');
  element.setAttribute('tabindex', '0');
  element.setAttribute('aria-label', `Track waybill ${waybill}`);
  Object.assign(element.style, { cursor: 'pointer', color: '#1677ff', textDecoration: 'underline' });
  element.addEventListener('click', () => announceWaybill(waybill));
  element.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    announceWaybill(waybill);
  });
};

export default defineContentScript({
  matches: ['https://valmo-metabase.meeshogcp.in/*'],
  runAt: 'document_idle',
  main() {
    const enhance = (): void => {
      for (const element of document.querySelectorAll<HTMLElement>('span, td, [role="cell"]')) enhanceElement(element);
    };
    enhance();
    const observer = new MutationObserver(enhance);
    observer.observe(document.documentElement, { childList: true, subtree: true });
  },
});
