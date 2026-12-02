/** An error with an HTTP status that the error middleware turns into `{ message, code }`. */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
  ) {
    super(message)
  }
}

export const badRequest = (message: string, code = 'bad_request') => new HttpError(400, message, code)
export const unauthorized = (message = 'Not signed in') => new HttpError(401, message, 'unauthorized')
export const forbidden = (message = 'Not allowed') => new HttpError(403, message, 'forbidden')
export const notFound = (what: string) => new HttpError(404, `${what} not found`, 'not_found')
export const conflict = (message: string, code = 'conflict') => new HttpError(409, message, code)
