import { USER_AGENT } from '../shared/constants'

export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly url: string
  ) {
    super(message)
  }
}

export async function fetchText(
  url: string,
  options: {
    headers?: Record<string, string>
    timeoutMs?: number
    accept?: string
  } = {}
): Promise<string> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 15000)
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: options.accept ?? '*/*',
        ...options.headers
      }
    })
    if (!response.ok) {
      throw new HttpError(`Request failed (${response.status}) for ${url}`, response.status, url)
    }
    return await response.text()
  } finally {
    clearTimeout(timeout)
  }
}

export async function fetchJson<T>(
  url: string,
  options: {
    headers?: Record<string, string>
    timeoutMs?: number
    accept?: string
  } = {}
): Promise<T> {
  const text = await fetchText(url, {
    ...options,
    accept: options.accept ?? 'application/json'
  })
  return JSON.parse(text) as T
}

export async function fetchNws<T>(url: string): Promise<T> {
  return fetchJson<T>(url, {
    accept: 'application/geo+json',
    headers: {
      Accept: 'application/geo+json'
    }
  })
}
