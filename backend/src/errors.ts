export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
export const bad = (message: string, status = 400): never => {
  throw new HttpError(status, message);
};
