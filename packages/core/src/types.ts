export type Impact = 'high' | 'medium' | 'low' | 'holiday' | 'unknown'

export interface EconomicEvent {
  /** Stable id derived from source, currency, title and time. */
  id: string
  title: string
  /** ISO 4217 code of the affected currency, e.g. USD. */
  currency: string
  /** Country name for the currency, e.g. United States. */
  country: string
  /** ISO 8601 timestamp in UTC. */
  date: string
  impact: Impact
  forecast: string | null
  previous: string | null
  actual: string | null
  source: string
  url: string | null
}

export interface EventQuery {
  /** Inclusive lower bound. */
  from?: Date | string
  /** Exclusive upper bound. */
  to?: Date | string
  /** Impact levels to keep. Defaults to all levels. */
  impact?: Impact[]
  /** Currency codes to keep, e.g. ['USD', 'EUR']. */
  currencies?: string[]
  /** Free-text search over the title. */
  search?: string
}

export interface ProviderContext {
  timeoutMs?: number
  userAgent?: string
  fetch?: typeof fetch
}

export interface CalendarProvider {
  /** Human readable provider name. */
  readonly name: string
  fetchEvents(context?: ProviderContext): Promise<EconomicEvent[]>
}

export interface CacheOptions {
  /** Where to keep the on-disk cache. Defaults to the OS temp dir. */
  dir?: string
  /** How long a cached response stays fresh. Defaults to 15 minutes. */
  ttlMs?: number
  /** Disable caching entirely. */
  disabled?: boolean
}

export interface EconCalendarOptions extends CacheOptions {
  provider?: CalendarProvider
  timeoutMs?: number
  userAgent?: string
  fetch?: typeof fetch
  /** Extra logging hook, used by the CLI with --verbose. */
  onDebug?: (message: string) => void
}
