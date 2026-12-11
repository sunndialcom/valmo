export interface ToastFailure { readonly waybill?: string; readonly reason: string }

export class ErrorToast {
  private readonly root: HTMLDivElement;
  public constructor(private readonly document: Document) {
    this.root = document.createElement('div');
    this.root.dataset.valmoExtension = 'error-toast';
    Object.assign(this.root.style, {
      position: 'fixed', right: '24px', bottom: '44px', zIndex: '2147483647',
      width: 'min(420px, calc(100vw - 48px))', padding: '20px 48px 18px 20px',
      borderRadius: '6px', background: '#f04422', color: 'white',
      fontFamily: 'Arial, sans-serif', boxShadow: '0 8px 24px rgba(0,0,0,.2)',
    });
    this.root.setAttribute('role', 'alert');
  }

  public show(title: string, message: string, failures: readonly ToastFailure[] = []): void {
    this.root.replaceChildren();
    const heading = this.document.createElement('strong');
    heading.textContent = title;
    heading.style.display = 'block';
    heading.style.marginBottom = '8px';
    const body = this.document.createElement('div');
    body.textContent = message;
    const list = this.document.createElement('ul');
    list.style.margin = '10px 0 0';
    for (const failure of failures) {
      const item = this.document.createElement('li');
      item.textContent = failure.waybill ? `${failure.waybill}: ${failure.reason}` : failure.reason;
      list.append(item);
    }
    const close = this.document.createElement('button');
    close.type = 'button'; close.textContent = '×'; close.setAttribute('aria-label', 'Close');
    Object.assign(close.style, { position: 'absolute', right: '12px', top: '10px', border: '0', background: 'transparent', color: 'white', fontSize: '24px', cursor: 'pointer' });
    close.addEventListener('click', () => this.hide());
    this.root.append(heading, body);
    if (failures.length > 0) this.root.append(list);
    this.root.append(close);
    if (!this.root.isConnected) this.document.body.append(this.root);
  }

  public hide(): void { this.root.remove(); }
}
