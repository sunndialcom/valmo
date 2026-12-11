import { describe, expect, it } from 'vitest';
import { TrackingModal } from '~/core/components/tracking-modal';

describe('inventory tracking modal', () => {
  it('renders a tracking dialog without navigating', () => {
    const modal = new TrackingModal(document);
    modal.show({ waybill: 'VL0001', events: [{ eventType: 'INSCAN', locationName: 'PCJA' }] });
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('INSCAN');
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('PCJA');
    modal.close();
  });
});
