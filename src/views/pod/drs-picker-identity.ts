// src/views/pod/drs-picker-identity.ts
const ROUTE = '/captain/pod/drs-closure';
const PICKER_REQUEST = 'valmo:read-drs-picker-identity';
const PICKER_REPLY = 'data-valmo-drs-picker-id';
const UNCOMMITTED = 'uncommitted';
const PICKER_SELECTOR = 'input[type="text"][placeholder="Select Delivery Executive"]';
const REACT_FIBER_PREFIX = '__reactFiber$';
const MAX_FIBER_DEPTH = 12;
const MAX_ROOT_DEPTH = 128;
const HOST_ROOT_TAG = 3;

/** Reads the host's committed ID on demand; the editable search field only exposes its label. */
export function readDrsPickerIdentity(picker: HTMLInputElement): string | null {
  if (!picker.matches(PICKER_SELECTOR)) return null;
  picker.removeAttribute(PICKER_REPLY);
  try {
    picker.dispatchEvent(new Event(PICKER_REQUEST, { bubbles: true }));
    return picker.getAttribute(PICKER_REPLY);
  } finally {
    picker.removeAttribute(PICKER_REPLY);
  }
}

/** Replies in the page world without modifying React state or observing requests. */
export function publishDrsPickerIdentity(event: Event): void {
  const picker = event.target;
  if (!(picker instanceof HTMLInputElement) || !picker.matches(PICKER_SELECTOR)) return;
  if (picker.ownerDocument.defaultView?.location.pathname !== ROUTE || !isExecutivePicker(picker)) {
    return;
  }
  const id = findCommittedRiderId(picker);
  if (id !== undefined) picker.setAttribute(PICKER_REPLY, id);
}

function isExecutivePicker(picker: HTMLInputElement): boolean {
  for (
    let group = picker.parentElement;
    group && group !== document.body;
    group = group.parentElement
  ) {
    if (group.querySelectorAll(PICKER_SELECTOR).length !== 1) return false;
    const actions = [...group.querySelectorAll('button')];
    const validation = actions.filter((button) => button.textContent?.trim() === 'Validate FE');
    if (validation.length) {
      return (
        validation.length === 1 && actions.some((button) => button.ariaLabel === 'Re-sync Data')
      );
    }
  }
  return false;
}

function readProperty(target: unknown, key: PropertyKey): unknown {
  if (typeof target !== 'object' || target === null) return undefined;
  return Object.getOwnPropertyDescriptor(target, key)?.value;
}

function findCommittedRiderId(picker: HTMLInputElement): string | undefined {
  const key = Object.getOwnPropertyNames(picker).find((name) =>
    name.startsWith(REACT_FIBER_PREFIX),
  );
  if (!key) return undefined;
  const host = readProperty(picker, key);
  const current = findPickerOwner(host, picker);
  const alternate = findPickerOwner(readProperty(host, 'alternate'), picker);
  if (!current && !alternate) return undefined;
  if (current === alternate) return riderIdFrom(current, picker);
  const firstId = riderIdFrom(current, picker);
  const secondId = riderIdFrom(alternate, picker);
  if (firstId === secondId) return firstId;
  const isFirstCurrent = belongsToCurrentRoot(current);
  const isSecondCurrent = belongsToCurrentRoot(alternate);
  if (isFirstCurrent === isSecondCurrent) return undefined;
  return isFirstCurrent ? firstId : secondId;
}

function findPickerOwner(host: unknown, picker: HTMLInputElement): unknown {
  let fiber = host;
  for (let depth = 0; fiber && depth < MAX_FIBER_DEPTH; depth += 1) {
    const props = readProperty(fiber, 'memoizedProps');
    if (isPickerOwner(props, fiber, picker)) return fiber;
    fiber = readProperty(fiber, 'return');
  }
  return undefined;
}

function isPickerOwner(props: unknown, fiber: unknown, picker: HTMLInputElement): boolean {
  const wrapper = readProperty(readProperty(fiber, 'child'), 'stateNode');
  return (
    readProperty(props, 'placeholder') === picker.placeholder &&
    Array.isArray(readProperty(props, 'options')) &&
    wrapper instanceof HTMLElement &&
    wrapper.contains(picker)
  );
}

function riderIdFrom(owner: unknown, picker: HTMLInputElement): string | undefined {
  const props = readProperty(owner, 'memoizedProps');
  const wrapper = readProperty(readProperty(owner, 'child'), 'stateNode');
  if (!(wrapper instanceof HTMLElement)) return undefined;
  const value = readProperty(props, 'value');
  if (value === null || wrapper.querySelector('[role="listbox"]')) return UNCOMMITTED;
  const options = readProperty(props, 'options');
  if (typeof value !== 'string' || !/^\d+$/.test(value) || !Array.isArray(options))
    return undefined;
  const matching = options.filter((option) => readProperty(option, 'value') === value);
  const [option] = matching;
  return matching.length === 1 && readProperty(option, 'label') === picker.value
    ? value
    : undefined;
}

function belongsToCurrentRoot(owner: unknown): boolean {
  // React can share a child across parent alternates during a bailout.
  const candidates = [owner];
  const seen = new Set<unknown>();
  while (candidates.length && seen.size < MAX_ROOT_DEPTH) {
    const fiber = candidates.pop();
    if (!fiber || seen.has(fiber)) continue;
    seen.add(fiber);
    if (readProperty(fiber, 'tag') === HOST_ROOT_TAG) {
      if (readProperty(readProperty(fiber, 'stateNode'), 'current') === fiber) return true;
      continue;
    }
    const parent = readProperty(fiber, 'return');
    for (const candidate of [parent, readProperty(parent, 'alternate')]) {
      if (hasFiberChild(candidate, fiber)) candidates.push(candidate);
    }
  }
  return false;
}

function hasFiberChild(parent: unknown, child: unknown): boolean {
  let sibling = readProperty(parent, 'child');
  for (let count = 0; sibling && count < MAX_ROOT_DEPTH; count += 1) {
    if (sibling === child) return true;
    sibling = readProperty(sibling, 'sibling');
  }
  return false;
}
