// src/core/components/tracking-modal.ts
import type { TrackingDetails } from '~/core/models/tracking';

export class TrackingModal {
  private readonly root: HTMLDivElement;
  public constructor(private readonly document: Document) {
    this.root = document.createElement('div');
    Object.assign(this.root.style, { position: 'fixed', inset: '0', zIndex: '2147483646', background: 'rgba(0,0,0,.35)', display: 'grid', placeItems: 'center' });
  }
  public showLoading(waybill: string): void {
    const content = this.document.createElement('p');
    content.textContent = 'Loading tracking…';
    this.render(waybill, content);
  }

  public show(details: TrackingDetails): void {
    const content = details.events.length > 0
      ? this.createTimeline(details)
      : this.createMessage('No tracking events found.');
    this.render(details.waybill, content);
  }

  public showError(message: string): void {
    this.render('Tracking', this.createMessage(message));
  }

  public close(): void { this.root.remove(); }

  private createTimeline(details: TrackingDetails): HTMLUListElement {
    const list = this.document.createElement('ul');
    for (const event of details.events) {
      const item = this.document.createElement('li');
      const type = this.document.createElement('strong');
      type.textContent = event.eventType;
      const location = this.document.createElement('span');
      location.textContent = event.locationName ?? '';
      item.append(type, location);
      list.append(item);
    }
    return list;
  }

  private createMessage(message: string): HTMLParagraphElement {
    const paragraph = this.document.createElement('p');
    paragraph.textContent = message;
    return paragraph;
  }

  private render(title: string, content: HTMLElement): void {
    this.root.replaceChildren();
    const panel = this.document.createElement('section');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    Object.assign(panel.style, { width: 'min(680px, calc(100vw - 48px))', maxHeight: '80vh', overflow: 'auto', background: 'white', borderRadius: '8px', padding: '24px', fontFamily: 'Arial, sans-serif' });
    const heading = this.document.createElement('h2');
    heading.textContent = `Tracking: ${title}`;
    const close = this.document.createElement('button');
    close.type = 'button';
    close.textContent = 'Close';
    close.addEventListener('click', () => this.close());
    panel.append(heading, content, close);
    this.root.append(panel);
    if (!this.root.isConnected) this.document.body.append(this.root);
  }
}
