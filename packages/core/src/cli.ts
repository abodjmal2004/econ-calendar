import { readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import pc from 'picocolors'
import { EconCalendar } from './calendar.js'
import { formatEvents, formatEvent } from './format.js'
import { toIcs } from './ics.js'
import { toRss } from './rss.js'
import { toCsv } from './csv.js'
import type { EconomicEvent, Impact } from './types.js'

export const VERSION = '0.1.1'

const IMPACTS: Impact[] = ['high', 'medium', 'low', 'holiday', 'unknown']

const HELP = `econ-calendar — economic events for traders, straight from the terminal

Usage:
  econ-calendar [command] [options]

Commands:
  today                 Events for today (default)
  tomorrow              Events for tomorrow
  week                  Events for the next 7 days
  next [count]          The next events from now (default 5)
  ics [file]            Write the selection as an .ics calendar file
  rss [file]            Write the selection as an .rss feed
  json                  Print the selection as JSON

Options:
  --impact <list>       high, medium, low, holiday (comma separated)
  --currency <list>     USD, EUR, GBP ... (comma separated)
  --search <text>       Filter by text in the event title
  --tz <zone>           IANA timezone for display, e.g. Asia/Amman
  --limit <n>           Maximum number of events
  --json                Print JSON instead of text
  --format csv          Print the selected events as CSV
  --no-cache            Ignore the on-disk cache
  --cache-dir <dir>     Where to keep the cache
  --verbose             Log fetch details
  --list-currencies     Print the currencies seen in the feed
  -h, --help            Show this help
  -V, --version         Show the version

Examples:
  econ-calendar today --impact high
  econ-calendar week --currency USD,EUR --tz Asia/Amman
  econ-calendar next 10 --json
  econ-calendar ics week.ics week --impact high
  econ-calendar rss feed.xml week --impact high
`

interface Parsed {
  command: string
  args: string[]
  impact?: Impact[]
  currency?: string[]
  search?: string
  tz?: string
  limit?: number
  json: boolean
  csv?: boolean
  cache: boolean
  cacheDir?: string
  verbose: boolean
  help: boolean
  version: boolean
  listCurrencies: boolean
}

class UsageError extends Error {}

export interface Config {
  tz?: string
  impact?: Impact[]
  currency?: string[]
  search?: string
  limit?: number
}

interface ConfigOptions {
  cwd?: string
  home?: string
}

const CONFIG_FILES = ['econ-calendar.config.json', '.econ-calendarrc']

function configList(value: unknown, key: string): string[] {
  if (typeof value === 'string') return value.split(',').map(item => item.trim()).filter(Boolean)
  if (Array.isArray(value) && value.every(item => typeof item === 'string')) return value
  throw new UsageError(`"${key}" in the config file must be a string or an array of strings`)
}

function parseConfig(text: string, file: string): Config {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch (error) {
    throw new UsageError(`Invalid JSON in ${file}: ${(error as Error).message}`)
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new UsageError(`${file} must contain a JSON object`)
  }
  const record = data as Record<string, unknown>
  const config: Config = {}
  if (record.tz !== undefined) {
    if (typeof record.tz !== 'string') throw new UsageError(`"tz" in ${file} must be a string`)
    config.tz = record.tz
  }
  if (record.impact !== undefined) config.impact = configList(record.impact, 'impact') as Impact[]
  if (record.currency !== undefined) config.currency = configList(record.currency, 'currency')
  if (record.search !== undefined) {
    if (typeof record.search !== 'string') throw new UsageError(`"search" in ${file} must be a string`)
    config.search = record.search
  }
  if (record.limit !== undefined) {
    if (typeof record.limit !== 'number' || !Number.isInteger(record.limit) || record.limit <= 0) {
      throw new UsageError(`"limit" in ${file} must be a positive integer`)
    }
    config.limit = record.limit
  }
  return config
}

async function readConfigFile(dir: string): Promise<Config | undefined> {
  for (const name of CONFIG_FILES) {
    const file = join(dir, name)
    try {
      return parseConfig(await readFile(file, 'utf8'), file)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue
      throw error
    }
  }
  return undefined
}

/** Read the first config file in each directory, with the current directory overriding home. */
export async function loadConfig(options: ConfigOptions = {}): Promise<Config> {
  const cwd = options.cwd ?? process.cwd()
  const home = options.home ?? homedir()
  const dirs = cwd === home ? [cwd] : [home, cwd]
  let config: Config = {}
  for (const dir of dirs) {
    const fromFile = await readConfigFile(dir)
    if (fromFile) config = { ...config, ...fromFile }
  }
  return config
}

export function configToArgs(config: Config): string[] {
  const args: string[] = []
  if (config.tz !== undefined) args.push('--tz', config.tz)
  if (config.impact && config.impact.length > 0) args.push('--impact', config.impact.join(','))
  if (config.currency && config.currency.length > 0) args.push('--currency', config.currency.join(','))
  if (config.search !== undefined) args.push('--search', config.search)
  if (config.limit !== undefined) args.push('--limit', String(config.limit))
  return args
}

export function parseArgs(argv: string[]): Parsed {
  const parsed: Parsed = { command: 'today', args: [], json: false, cache: true, verbose: false, help: false, version: false, listCurrencies: false }
  const known = new Set(['today', 'tomorrow', 'week', 'next', 'ics', 'rss', 'json'])
  const positional: string[] = []

  const value = (index: number, flag: string): string => {
    const next = argv[index + 1]
    if (next === undefined || next.startsWith('-')) throw new UsageError(`Missing value for ${flag}`)
    return next
  }

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? ''
    switch (arg) {
      case '-h':
      case '--help':
        parsed.help = true
        break
      case '-V':
      case '--version':
        parsed.version = true
        break
      case '--json':
        parsed.json = true
        break
      case '--format':
        if (value(i, arg) !== 'csv') throw new UsageError('--format expects csv')
        i += 1
        parsed.csv = true
        break
      case '--no-cache':
        parsed.cache = false
        break
      case '--verbose':
        parsed.verbose = true
        break
      case '--list-currencies':
        parsed.listCurrencies = true
        break
      case '--impact': {
        const list = value(i, arg).split(',').map(item => item.trim().toLowerCase())
        i += 1
        for (const item of list) {
          if (!IMPACTS.includes(item as Impact)) throw new UsageError(`Unknown impact "${item}". Use ${IMPACTS.join(', ')}`)
        }
        parsed.impact = list as Impact[]
        break
      }
      case '--currency': {
        parsed.currency = value(i, arg).split(',').map(item => item.trim().toUpperCase()).filter(Boolean)
        i += 1
        break
      }
      case '--search':
        parsed.search = value(i, arg)
        i += 1
        break
      case '--tz':
        parsed.tz = value(i, arg)
        i += 1
        break
      case '--limit': {
        const limit = Number(value(i, arg))
        i += 1
        if (!Number.isInteger(limit) || limit <= 0) throw new UsageError('--limit must be a positive integer')
        parsed.limit = limit
        break
      }
      case '--cache-dir':
        parsed.cacheDir = value(i, arg)
        i += 1
        break
      default:
        if (arg.startsWith('-')) throw new UsageError(`Unknown option: ${arg}`)
        positional.push(arg)
    }
  }

  if (positional.length > 0 && known.has(positional[0] ?? '')) {
    parsed.command = positional[0] ?? 'today'
    parsed.args = positional.slice(1)
  } else {
    parsed.args = positional
  }
  if (parsed.csv && (parsed.json || parsed.command === 'ics' || parsed.command === 'rss' || parsed.command === 'json' || parsed.listCurrencies)) {
    throw new UsageError('--format csv cannot be combined with another output mode')
  }
  return parsed
}

function selectEvents(all: EconomicEvent[], parsed: Parsed, now: Date): EconomicEvent[] {
  const startOf = (offsetDays: number): Date => {
    const date = new Date(now)
    date.setHours(0, 0, 0, 0)
    date.setDate(date.getDate() + offsetDays)
    return date
  }
  let events: EconomicEvent[]
  switch (parsed.command) {
    case 'tomorrow': {
      const from = startOf(1)
      const to = startOf(2)
      events = all.filter(event => {
        const time = new Date(event.date).getTime()
        return time >= from.getTime() && time < to.getTime()
      })
      break
    }
    case 'week':
      events = all.filter(event => new Date(event.date).getTime() >= now.getTime() && new Date(event.date).getTime() < now.getTime() + 7 * 86_400_000)
      break
    case 'next':
      events = all.filter(event => new Date(event.date).getTime() >= now.getTime())
      break
    case 'ics':
    case 'json':
      events = all.filter(event => new Date(event.date).getTime() >= now.getTime())
      break
    case 'today':
    default: {
      const from = startOf(0)
      const to = startOf(1)
      events = all.filter(event => {
        const time = new Date(event.date).getTime()
        return time >= from.getTime() && time < to.getTime()
      })
    }
  }
  return events
}

function applyFilters(events: EconomicEvent[], parsed: Parsed): EconomicEvent[] {
  return events.filter(event => {
    if (parsed.impact && parsed.impact.length > 0 && !parsed.impact.includes(event.impact)) return false
    if (parsed.currency && parsed.currency.length > 0 && !parsed.currency.includes(event.currency)) return false
    if (parsed.search && !event.title.toLowerCase().includes(parsed.search.toLowerCase())) return false
    return true
  })
}

export async function run(argv: string[], io = { out: (text: string) => process.stdout.write(text), err: (text: string) => process.stderr.write(text) }, configOptions: ConfigOptions = {}): Promise<number> {
  let parsed: Parsed
  try {
    const config = await loadConfig(configOptions)
    parsed = parseArgs([...configToArgs(config), ...argv])
  } catch (error) {
    io.err(`${pc.red('error:')} ${(error as Error).message}\n`)
    return 2
  }
  if (parsed.help) {
    io.out(HELP)
    return 0
  }
  if (parsed.version) {
    io.out(`${VERSION}\n`)
    return 0
  }

  const calendar = new EconCalendar({
    dir: parsed.cacheDir,
    disabled: !parsed.cache,
    onDebug: parsed.verbose ? message => io.err(pc.dim(`${message}\n`)) : undefined
  })

  let all: EconomicEvent[]
  try {
    all = await calendar.all()
  } catch (error) {
    io.err(`${pc.red('error:')} could not load the calendar: ${(error as Error).message}\n`)
    return 1
  }

  if (parsed.listCurrencies) {
    const codes = [...new Set(all.map(event => event.currency))].sort()
    io.out(`${codes.join(', ')}\n`)
    return 0
  }

  const now = new Date()
  let events = applyFilters(selectEvents(all, parsed, now), parsed)

  if (parsed.command === 'next') {
    const count = Number(parsed.args[0] ?? 5)
    if (!Number.isInteger(count) || count <= 0) {
      io.err(`${pc.red('error:')} next expects a positive integer\n`)
      return 2
    }
    events = events.slice(0, count)
  }
  if (parsed.limit) events = events.slice(0, parsed.limit)

  const options = { timeZone: parsed.tz }

  if (parsed.command === 'ics') {
    const file = parsed.args[0] ?? 'econ-calendar.ics'
    await writeFile(file, toIcs(events, { calendarName: `Economic calendar (${parsed.command})` }), 'utf8')
    io.out(`${pc.green('wrote')} ${events.length} events to ${file}\n`)
    return 0
  }

  if (parsed.command === 'rss') {
    const file = parsed.args[0] ?? 'econ-calendar.rss'
    await writeFile(file, toRss(events), 'utf8')
    io.out(`${pc.green('wrote')} ${events.length} events to ${file}\n`)
    return 0
  }

  if (parsed.command === 'json' || parsed.json) {
    io.out(`${JSON.stringify(events, null, 2)}\n`)
    return 0
  }

  if (parsed.csv) {
    io.out(toCsv(events, parsed.tz))
    return 0
  }

  if (events.length === 0) {
    io.out(`${pc.dim('No events matched your filters.')}\n`)
    return 0
  }
  io.out(`${formatEvents(events, options)}\n`)
  const high = events.filter(event => event.impact === 'high').length
  io.out(`${pc.dim(`${events.length} events · ${high} high impact${parsed.tz ? ` · times in ${parsed.tz}` : ''}`)}\n`)
  return 0
}

export { formatEvent }
