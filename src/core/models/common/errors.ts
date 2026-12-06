export class ValmoExtensionError extends Error {
  public constructor(message: string, public readonly code: string) {
    super(message);
    this.name = 'ValmoExtensionError';
  }
}

export class NetworkError extends ValmoExtensionError {
  public constructor(message: string) { super(message, 'network'); }
}

export class ValidationError extends ValmoExtensionError {
  public constructor(message: string) { super(message, 'validation'); }
}
