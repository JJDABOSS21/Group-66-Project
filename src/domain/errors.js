// One error type for every expected failure: bad input, sold out, not found.
// `code` is stable and machine-readable; `message` is for humans.
export class DomainError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
    this.details = details;
  }
}
