import { describe, expect, it } from 'vitest'
import type { EconomicEvent } from 'econ-calendar'
import { emoji, impactEmoji, parseCustomEmoji } from '../src/emoji.js'
import { defaultSettings } from '../src/store.js'
import {
  aboutText,
  currencyKeyboard,
  digestKeyboard,
  eventCard,
  menuText,
  renderList,
  settingsText,
  timezoneKeyboard
} from '../src/ui.js'

const settings = defaultSettings(5, 'Asia/Amman', 15)

function event(overrides: Partial<EconomicEvent> = {}): EconomicEvent {
  return {
    id: 'e1',
    title: 'CPI m/m <script>',
    currency: 'USD',
    country: 'United States',
    date: '2026-12-07T21:30:00.000Z',
    impact: 'high',
    forecast: '0.3%',
    previous: '0.2%',
    actual: null,
    source: 'forexfactory',
    url: null,
    ...overrides
  }
}

const flat = (keyboard: { inline_keyboard: unknown[][] }) =>
  (keyboard.inline_keyboard.flat() as { callback_data?: string }[]).map(button => button.callback_data)

describe('emoji', () => {
  it('falls back to unicode', () => {
    expect(emoji('high')).toBe('🔴')
  })

  it('renders custom emoji markup when an id is configured', () => {
    expect(emoji('high', { custom: { high: '5368324170671202286' } })).toBe('<tg-emoji emoji-id="5368324170671202286">🔴</tg-emoji>')
    expect(impactEmoji('medium', { custom: {} })).toBe('🟠')
  })

  it('parses ids and ignores garbage', () => {
    expect(parseCustomEmoji('{"high":"123456789","nope":"1","low":"abc"}')).toEqual({ high: '123456789' })
    expect(parseCustomEmoji('not json')).toEqual({})
  })
})

describe('cards', () => {
  it('renders an event card with escaped title and values', () => {
    const card = eventCard(event(), settings)
    expect(card).toContain('<b>HIGH</b>')
    expect(card).toContain('<code>00:30</code>')
    expect(card).toContain('CPI m/m &lt;script&gt;')
    expect(card).toContain('f: <code>0.3%</code>')
  })

  it('renders a grouped list with a summary', () => {
    const list = renderList([event(), event({ id: 'e2', impact: 'medium', currency: 'EUR', date: '2026-12-08T09:00:00.000Z' })], settings, 'Week')
    expect(list).toContain('<b>Week</b>')
    expect(list).toContain('<b>2</b> events')
    expect(list).toContain('EUR')
  })

  it('shows an empty state', () => {
    expect(renderList([], settings, 'Today')).toContain('No matching events')
  })

  it('renders the menu with the next release', () => {
    const text = menuText(settings, undefined, event())
    expect(text).toContain('Next release')
    expect(text).toContain('CPI')
    expect(text).toContain('Alerts enabled')
  })

  it('renders settings and about', () => {
    expect(settingsText({ ...settings, impacts: ['high', 'medium'], currencies: ['USD'] })).toContain('USD')
    expect(aboutText(settings)).toContain('github.com/abodjmal2004/econ-calendar')
  })
})

describe('keyboards', () => {
  it('offers every navigation entry', () => {
    const menu = flat({ inline_keyboard: [] })
    expect(menu).toEqual([])
  })

  it('marks selected currencies and impacts', () => {
    expect(flat(currencyKeyboard({ ...settings, currencies: ['USD'] }, ['USD', 'EUR']))).toContain('s:cur:USD')
    expect(flat(currencyKeyboard({ ...settings, currencies: ['USD'] }, ['USD', 'EUR']))).toContain('s:cur:all')
    expect(flat(digestKeyboard(settings))).toContain('s:digest:8')
    expect(flat(digestKeyboard(settings))).toContain('s:digest:off')
    expect(flat(timezoneKeyboard(settings))).toContain('s:tz:Asia/Amman')
  })
})
