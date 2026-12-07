export interface BotConfig {
  token: string
  /** Default timezone for new users. */
  defaultTimeZone: string
  /** Directory for the JSON store. */
  dataDir: string
  /** How often the scheduler looks for due reminders, in ms. */
  tickMs: number
  /** Window in which a reminder is considered due, in ms. */
  alertWindowMs: number
  /** Optional list of Telegram user ids allowed to use the bot. Empty = everyone. */
  allowedUsers: number[]
  /** Default lead time in minutes for new users. */
  defaultLeadMinutes: number
  /** Telegram ids that can open the admin panel. */
  adminIds: number[]
  /** Default interface language for new users and channels. */
  defaultLanguage: 'ar' | 'en'
  logLevel: 'debug' | 'info' | 'warn' | 'error'
}

function numberList(value: string | undefined): number[] {
  if (!value) return []
  return value
    .split(',')
    .map(item => Number(item.trim()))
    .filter(item => Number.isInteger(item) && item > 0)
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): BotConfig {
  const token = env.BOT_TOKEN?.trim()
  if (!token) throw new Error('BOT_TOKEN is required. Create a bot with @BotFather and put the token in the environment.')
  if (!/^\d+:[\w-]+$/.test(token)) throw new Error('BOT_TOKEN does not look like a Telegram bot token (expected "123456:ABC...").')

  return {
    token,
    defaultTimeZone: env.DEFAULT_TZ?.trim() || 'UTC',
    dataDir: env.DATA_DIR?.trim() || './data',
    tickMs: Number(env.TICK_MS ?? 30_000),
    alertWindowMs: Number(env.ALERT_WINDOW_MS ?? 90_000),
    allowedUsers: numberList(env.ALLOWED_USERS),
    defaultLeadMinutes: Number(env.DEFAULT_LEAD_MINUTES ?? 15),
    adminIds: numberList(env.ADMIN_IDS),
    defaultLanguage: env.DEFAULT_LANGUAGE === 'en' ? 'en' : 'ar',
    logLevel: (env.LOG_LEVEL as BotConfig['logLevel']) ?? 'info'
  }
}

/** Validate an IANA timezone name without throwing. */
export function isValidTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: zone })
    return true
  } catch {
    return false
  }
}
