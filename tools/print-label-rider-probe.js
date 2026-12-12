(() => {
  const normalize = (element) => (element.textContent ?? '').replace(/\s+/g, ' ').trim();
  const isVisible = (element) => {
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return element.isConnected && style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
  };
  const resync = [...document.querySelectorAll('button')].find(
    (button) => isVisible(button) && normalize(button) === 'Re-sync Data',
  );
  let toolbar = resync?.parentElement;
  while (toolbar && toolbar !== document.body) {
    if ([...toolbar.querySelectorAll('button')].some((button) => normalize(button) === 'Validate FE')) break;
    toolbar = toolbar.parentElement;
  }
  if (!toolbar || toolbar === document.body) {
    console.info('[valmo-rider-probe]', { foundToolbar: false });
    return;
  }
  const inputs = [...toolbar.querySelectorAll('input,select,[role="combobox"]')].filter(isVisible);
  const controls = inputs.map((control) => {
    const option = control instanceof HTMLSelectElement ? control.selectedOptions[0] : null;
    const raw = control instanceof HTMLInputElement ? control.value : option?.value ?? '';
    return {
      tag: control.tagName,
      role: control.getAttribute('role'),
      type: control instanceof HTMLInputElement ? control.type : null,
      valueIsNumericId: /^\d+$/.test(raw),
      numericId: /^\d+$/.test(raw) ? raw : null,
      selectedOptionValueIsNumericId: option ? /^\d+$/.test(option.value) : null,
      selectedOptionNumericId: option && /^\d+$/.test(option.value) ? option.value : null,
      attributeNames: [...control.attributes].map((attribute) => attribute.name),
      dataAttributeNames: [...control.attributes]
        .map((attribute) => attribute.name)
        .filter((name) => name.startsWith('data-')),
    };
  });
  console.info('[valmo-rider-probe]', { foundToolbar: true, controlCount: controls.length, controls });
})();
