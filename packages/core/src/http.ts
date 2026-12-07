import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 econ-calendar/0.1'

export interface FetchTextOptions {
  timeoutMs?: number
  userAgent?: string
  fetch?: typeof fetch
  retries?: number
  cache?: { dir?: string; ttlMs?: number; disabled?: boolean }
  onDebug?: (message: string) => void
}

export interface FetchTextResult {
  text: string
  status: number
  url: string
  fromCache: boolean
  fetchedAt: number
}

interface CacheEntry {
  url: string
  status: number
  text: string
  fetchedAt: number
}

function cacheFile(dir: string, url: string): string {
  const hash = createHash('sha1').update(url).digest('hex').slice(0, 16)
  return join(dir, `econ-calendar-${hash}.json`)
}

async function readCache(file: string, ttlMs: number): Promise<CacheEntry | null> {
  try {
    const entry = JSON.parse(await readFile(file, 'utf8')) as CacheEntry
    if (Date.now() - entry.fetchedAt > ttlMs) return null
    return entry
  } catch {
    return null
  }
}

async function writeCache(file: string, entry: CacheEntry): Promise<void> {
  try {
    await mkdir(join(file, '..'), { recursive: true })
    await writeFile(file, JSON.stringify(entry), 'utf8')
  } catch {
    // A read-only cache directory must never break a request.
  }
}

/**
 * Fetch a text resource with retries and an optional on-disk cache.
 * Throws when every attempt fails, so callers can fall back to another provider.
 */
export async function fetchText(url: string, options: FetchTextOptions = {}): Promise<FetchTextResult> {
  const ttlMs = options.cache?.ttlMs ?? 15 * 60_000
  const cacheDir = options.cache?.dir ?? tmpdir()
  const cacheEnabled = options.cache?.disabled !== true
  const file = cacheFile(cacheDir, url)

  if (cacheEnabled) {
    const cached = await readCache(file, ttlMs)
    if (cached) {
      options.onDebug?.(`cache hit ${url}`)
      return { text: cached.text, status: cached.status, url, fromCache: true, fetchedAt: cached.fetchedAt }
    }
  }

  const attempts = Math.max(1, options.retries ?? 2)
  let lastError: unknown
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const doFetch = options.fetch ?? fetch
      const res = await doFetch(url, {
        redirect: 'follow',
        headers: {
          'user-agent': options.userAgent ?? DEFAULT_USER_AGENT,
          accept: 'application/json,text/html;q=0.9,*/*;q=0.8',
          'accept-language': 'en-US,en;q=0.9'
        },
        signal: AbortSignal.timeout(options.timeoutMs ?? 15_000)
      })
      const text = await res.text()
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`)
      if (cacheEnabled) await writeCache(file, { url, status: res.status, text, fetchedAt: Date.now() })
      options.onDebug?.(`fetched ${url} (${text.length} bytes)`)
      return { text, status: res.status, url, fromCache: false, fetchedAt: Date.now() }
    } catch (error) {
      lastError = error
      options.onDebug?.(`attempt ${attempt}/${attempts} failed for ${url}: ${(error as Error).message}`)
      if (attempt < attempts) await new Promise(resolve => setTimeout(resolve, 500 * attempt))
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError))
}
