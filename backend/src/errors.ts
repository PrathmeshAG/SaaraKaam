export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
// A function declaration (not an arrow) so TypeScript knows code after `if (!x) bad(...)` cannot continue.
export function bad(message: string, status = 400): never {
  throw new HttpError(status, message);
}
