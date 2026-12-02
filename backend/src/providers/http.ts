/** Error from an outside provider. `status` is the provider's HTTP status; `body` is its parsed reply. */
export class ProviderError extends Error {
  constructor(
    readonly provider: string,
    readonly status: number,
    readonly body: unknown,
    message: string,
  ) {
    super(`${provider}: ${message}`)
  }
}

/** JSON request with a timeout. Non-2xx replies throw ProviderError with the provider's message. */
export async function jsonRequest<T>(
  provider: string,
  url: string,
  init: { method?: string; headers?: Record<string, string>; body?: unknown; timeoutMs?: number } = {},
): Promise<T> {
  const res = await fetch(url, {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
    headers: { Accept: 'application/json', ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }), ...init.headers },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(init.timeoutMs ?? 15_000),
  })
  const text = await res.text()
  let parsed: unknown = text
  try {
    parsed = text ? JSON.parse(text) : undefined
  } catch {
    // keep the raw text
  }
  if (!res.ok) {
    const b = parsed as { error?: { description?: string } | string; message?: string } | undefined
    const msg = (typeof b?.error === 'object' && b.error?.description) || b?.message || (typeof b?.error === 'string' ? b.error : '') || `HTTP ${res.status}`
    throw new ProviderError(provider, res.status, parsed, msg)
  }
  return parsed as T
}

export const basicAuth = (user: string, pass: string) => `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`
