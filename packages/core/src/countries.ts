/** Currency -> issuing country. Covers every currency used by ForexFactory. */
export const CURRENCY_COUNTRIES: Record<string, string> = {
  USD: 'United States',
  EUR: 'Euro Area',
  GBP: 'United Kingdom',
  JPY: 'Japan',
  AUD: 'Australia',
  NZD: 'New Zealand',
  CAD: 'Canada',
  CHF: 'Switzerland',
  CNY: 'China',
  CNH: 'China',
  HKD: 'Hong Kong',
  SGD: 'Singapore',
  INR: 'India',
  BRL: 'Brazil',
  MXN: 'Mexico',
  ZAR: 'South Africa',
  TRY: 'Turkey',
  RUB: 'Russia',
  SEK: 'Sweden',
  NOK: 'Norway',
  DKK: 'Denmark',
  PLN: 'Poland',
  CZK: 'Czech Republic',
  HUF: 'Hungary',
  RON: 'Romania',
  ILS: 'Israel',
  SAR: 'Saudi Arabia',
  AED: 'United Arab Emirates',
  EGP: 'Egypt',
  KWD: 'Kuwait',
  QAR: 'Qatar',
  KRW: 'South Korea',
  TWD: 'Taiwan',
  THB: 'Thailand',
  IDR: 'Indonesia',
  MYR: 'Malaysia',
  PHP: 'Philippines',
  VND: 'Vietnam',
  ARS: 'Argentina',
  CLP: 'Chile',
  COP: 'Colombia',
  PEN: 'Peru',
  ISK: 'Iceland'
}

export function countryFor(currency: string): string {
  return CURRENCY_COUNTRIES[currency.toUpperCase()] ?? currency.toUpperCase()
}

/** ISO country code (lowercase) for flag emojis, where we know it. */
const CURRENCY_ISO: Record<string, string> = {
  USD: 'us', EUR: 'eu', GBP: 'gb', JPY: 'jp', AUD: 'au', NZD: 'nz', CAD: 'ca', CHF: 'ch',
  CNY: 'cn', CNH: 'cn', HKD: 'hk', SGD: 'sg', INR: 'in', BRL: 'br', MXN: 'mx', ZAR: 'za',
  TRY: 'tr', RUB: 'ru', SEK: 'se', NOK: 'no', DKK: 'dk', PLN: 'pl', CZK: 'cz', HUF: 'hu',
  RON: 'ro', ILS: 'il', SAR: 'sa', AED: 'ae', EGP: 'eg', KWD: 'kw', QAR: 'qa', KRW: 'kr',
  TWD: 'tw', THB: 'th', IDR: 'id', MYR: 'my', PHP: 'ph', VND: 'vn', ARS: 'ar', CLP: 'cl',
  COP: 'co', PEN: 'pe', ISK: 'is'
}

export function flagFor(currency: string): string {
  const iso = CURRENCY_ISO[currency.toUpperCase()]
  if (!iso) return '🏳️'
  if (iso === 'eu') return '🇪🇺'
  return String.fromCodePoint(...[...iso].map(letter => 0x1f1e6 + letter.charCodeAt(0) - 97))
}

export const IMPACT_ICONS = { high: '🔴', medium: '🟠', low: '🟡', holiday: '🏖️', unknown: '⚪' } as const

export function iconFor(impact: string): string {
  return IMPACT_ICONS[impact as keyof typeof IMPACT_ICONS] ?? '⚪'
}
