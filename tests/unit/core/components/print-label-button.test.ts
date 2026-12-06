import { describe, expect, it, vi } from 'vitest';
import { createPrintLabelButton } from '~/core/components/print-label-button';

describe('createPrintLabelButton', () => {
  it('renders the native-style accessible button and busy state', () => {
    const click = vi.fn();
    const reference = document.createElement('button');
    reference.style.height = '43px';
    reference.style.backgroundColor = 'rgb(11, 53, 110)';
    const controller = createPrintLabelButton(document, reference, click);
    document.body.append(controller.element);
    expect(controller.element.textContent).toBe('Print Label');
    controller.element.click();
    expect(click).toHaveBeenCalledOnce();
    controller.setBusy(true);
    expect(controller.element.disabled).toBe(true);
    expect(controller.element.textContent).toContain('Preparing');
    controller.dispose();
  });
});
