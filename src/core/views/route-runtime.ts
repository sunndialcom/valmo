export type RouteView = () => (() => void);

export const watchRoute = (
  document: Document,
  pathname: string,
  start: RouteView,
): (() => void) => {
  let cleanup: (() => void) | undefined;
  let active = false;
  let scheduled = false;

  const sync = (): void => {
    scheduled = false;
    const matches = window.location.pathname === pathname;
    if (matches && !active) {
      cleanup = start();
      active = true;
      return;
    }
    if (!matches && active) {
      cleanup?.();
      cleanup = undefined;
      active = false;
    }
  };
  const schedule = (): void => {
    if (scheduled) return;
    scheduled = true;
    window.queueMicrotask(sync);
  };
  const pushState = history.pushState.bind(history);
  const replaceState = history.replaceState.bind(history);
  history.pushState = ((...args: Parameters<History['pushState']>) => {
    pushState(...args);
    schedule();
  }) as History['pushState'];
  history.replaceState = ((...args: Parameters<History['replaceState']>) => {
    replaceState(...args);
    schedule();
  }) as History['replaceState'];
  window.addEventListener('popstate', schedule);
  const observer = new MutationObserver(schedule);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  sync();

  return () => {
    observer.disconnect();
    window.removeEventListener('popstate', schedule);
    cleanup?.();
    history.pushState = pushState;
    history.replaceState = replaceState;
  };
};
