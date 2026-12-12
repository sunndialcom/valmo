(() => {
  const exactText = (element) => (element.textContent ?? '').replace(/\s+/g, ' ').trim();
  const visible = (element) => {
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return (
      element.isConnected &&
      style.display !== 'none' &&
      style.visibility !== 'hidden' &&
      rect.width > 0 &&
      rect.height > 0
    );
  };
  const buttons = [...document.querySelectorAll('button')].filter(visible);
  const resync = buttons.find((button) => exactText(button) === 'Re-sync Data');
  const validate = buttons.find((button) => exactText(button) === 'Validate FE');
  let toolbar = resync?.parentElement;
  while (toolbar && toolbar !== document.body) {
    const containsValidate = [...toolbar.querySelectorAll('button')].some(
      (button) => exactText(button) === 'Validate FE',
    );
    if (containsValidate) break;
    toolbar = toolbar.parentElement;
  }
  const controls = toolbar
    ? [...toolbar.querySelectorAll('button,[role="combobox"],input,select')].filter(visible)
    : [];
  const summary = {
    foundResync: Boolean(resync),
    foundValidate: Boolean(validate),
    toolbarFound: Boolean(toolbar && toolbar !== document.body),
    candidateCount: controls.length,
    candidates: controls.map((element) => ({
      tag: element.tagName,
      text: exactText(element),
      role: element.getAttribute('role'),
      ariaLabel: element.getAttribute('aria-label'),
      sameAsResync: element === resync,
      sameAsValidate: element === validate,
    })),
  };
  console.info('[valmo-toolbar-probe]', summary);
  return summary;
})();
