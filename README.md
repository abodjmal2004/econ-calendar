<p align="center"><img src="assets/banner.png" alt="econ-calendar" width="100%"></p>

# econ-calendar

Economic calendar for traders: a typed TypeScript library that scrapes ForexFactory (and, opt-in, Investing.com) into clean, timezone-aware events, plus a Telegram bot that warns you **before** the release.

[![CI](https://github.com/abodjmal2004/econ-calendar/actions/workflows/ci.yml/badge.svg)](https://github.com/abodjmal2004/econ-calendar/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/econ-calendar.svg)](https://www.npmjs.com/package/econ-calendar)
[![license](https://img.shields.io/npm/l/econ-calendar.svg)](./LICENSE)

```
Mon 7 Dec
16:30 🔴 🇪🇺 EUR — ECB President-Designate Hernandez de Cos Speaks
17:00 🟠 🇺🇸 USD — ISM Services PMI        f:52.1  p:52.4
18:00 🟡 🇬🇧 GBP — 10-y Bond Auction       p:4.42%
```

## Why

Most traders lose money on the minutes around a data release, not on their strategy. Existing calendars are built for the browser: no API, no alerts that fit your own filters, and times in someone else's timezone.

`econ-calendar` gives you the data as plain objects, in UTC, with impact levels, forecast and previous values. Everything else (filters, reminders, digests, exports) is built on top of that.

## Install

```bash
npm install econ-calendar
# or run it without installing
npx econ-calendar today --impact high
```

## Library

```ts
import { EconCalendar, formatEvents, toIcs, toRss } from 'econ-calendar'

const calendar = new EconCalendar() // 10 minute cache, on disk too

// Today's high-impact releases, in your own timezone
const events = await calendar.events({
  from: new Date(),
  to: new Date(Date.now() + 7 * 86_400_000),
  impact: ['high'],
  currencies: ['USD', 'EUR']
})

console.log(formatEvents(events, { timeZone: 'Asia/Amman' }))

// The next release, for a dashboard or a bot
const [next] = await calendar.next(1)
console.log(next?.title, next?.date)

// Export to Google Calendar / Apple Calendar / Outlook
await writeFile('week.ics', toIcs(events))
```

Every event looks like this:

```ts
{
  id: 'f07ff353219f',          // stable across runs
  title: 'CPI m/m',
  currency: 'USD',
  country: 'United States',
  date: '2026-12-07T21:30:00.000Z',
  impact: 'high',              // high | medium | low | holiday | unknown
  forecast: '0.3%',
  previous: '0.2%',
  actual: null,
  source: 'forexfactory',
  url: null
}
```

## CLI

```bash
econ-calendar                        # today
econ-calendar tomorrow
econ-calendar week --impact high
econ-calendar next 10 --currency USD,EUR --tz Asia/Amman
econ-calendar today --json           # machine readable
econ-calendar week --format csv --tz America/Santiago > events.csv
econ-calendar ics week.ics week      # importable calendar file
econ-calendar rss feed.xml week      # RSS 2.0 feed for a feed reader
econ-calendar --list-currencies
```

Exit codes: `0` success, `1` fetch failure, `2` bad usage. Useful in scripts:

```bash
econ-calendar today --impact high --limit 1 | head -3 || notify-send "No high impact news"
```

### Configuration file

Put the options you use every day in `econ-calendar.config.json` (or `.econ-calendarrc`) instead of repeating them on every run. The CLI reads both files, in this order:

1. Your home directory.
2. The current directory, which overrides the home file.

Within one directory `econ-calendar.config.json` wins if both files exist. CLI flags always override the file.

```json
{
  "tz": "Asia/Amman",
  "impact": ["high", "medium"],
  "currency": ["USD", "EUR"],
  "search": "CPI",
  "limit": 10
}
```

| Key | Type | Description |
| --- | --- | --- |
| `tz` | string | IANA timezone for display, e.g. `Asia/Amman` |
| `impact` | string[] or comma separated string | Impact levels to keep |
| `currency` | string[] or comma separated string | Currency codes to keep |
| `search` | string | Free-text filter over the event title |
| `limit` | positive integer | Maximum number of events |

## Telegram bot

A ready-made bot lives in [`packages/bot`](./packages/bot). It sends a reminder N minutes before each release, a daily digest, and answers `/today`, `/week`, `/next`.

```bash
cd packages/bot
BOT_TOKEN=123456:ABC... DEFAULT_TZ=Asia/Amman pnpm start
```

### Alerts that read like a trader wrote them

Reminders are grouped per currency and per lead time, so three USD releases in the same minute arrive as one message instead of three:

```text
🚨 #تنبيه :

💵 أخبار الدولار الأمريكي المهمة بعد 5 دقائق .. 🇺🇸

🟥 Nonfarm Payrolls
🟥 Unemployment Rate

⬅️ بعد 5 دقائق .. 🔥
🕒 التوقيت: 16:30 · Asia/Amman
📊 التوقع: 180K · السابق: 150K
```

Every event card also starts with its local time (`🕒 16:30`), then impact, currency and title, so the schedule is readable at a glance. The Arabic UI is the default (`DEFAULT_LANGUAGE=ar`), and premium custom emoji can be enabled by dropping Telegram emoji ids into `data/emoji.json` — a ready set is included.

### Channels and groups

Add the bot as an **administrator** to any channel or group and it registers the chat for its owner automatically:

1. Add `@your_bot` to the channel as an admin.
2. The bot posts a welcome message in the channel and sends the owner a private message with a settings button.
3. `/channels` lists every linked chat; each one has its own impact, currency, lead-time, timezone and language settings.

Channel alerts are independent from personal alerts: pausing your own reminders does not pause the channel, and removing the bot from the channel unlinks it.

| Command | What it does |
| --- | --- |
| `/today`, `/week`, `/next [n]` | List events in your timezone |
| `/settings` | Inline keyboard with every switch |
| `/channels` | Linked channels and groups, with per-chat settings |
| `/alerts_on`, `/alerts_off` | Master switch for reminders |
| `/digest 8`, `/digest off` | Daily digest at a local hour |
| `/lead 5,15,30,60` | Minutes before the event |
| `/impact high,medium` | Impact filter |
| `/currency USD,EUR`, `/currency all` | Currency filter |
| `/tz Asia/Amman` | Timezone |
| `/mute 60`, `/mute off` | Pause reminders |
| `/lang ar`, `/lang en` | Arabic or English |

Every feature can be switched off per user, from the keyboard or with a command. No feature is forced on anyone.

Run it with Docker:

```bash
docker compose up -d
```

## Data source
For saved ForexFactory pages, see the [HTML parser contract and offline example](docs/html-parser.md).

ForexFactory has no public API. This project reads the same weekly JSON feed that powers their embeddable calendar (`nfs.faireconomy.media`), plus a parser for their classic `calendar__row` HTML table that you can point at a saved page or a proxy. Both parsers live in [`packages/core/src/providers/forexfactory.ts`](./packages/core/src/providers/forexfactory.ts) and are covered by tests against real fixtures.

### Investing.com (opt-in provider)

Investing.com publishes a richer calendar with actual values and revised figures. The provider in [`packages/core/src/providers/investing.ts`](./packages/core/src/providers/investing.ts) reads its classic calendar table markup (`tr.js-event-item` rows) and returns the same normalized events: UTC ISO times, impact mapped from the volatility bulls (or the "Volatility Expected" label), forecast/previous/actual, country, and a link to the event page. When a previous figure was revised, the displayed (revised) value is what `previous` holds.

Investing.com has no public API for this calendar and fronts the page with Cloudflare, so a plain fetch often returns a 403 or a JavaScript challenge, depending on the region. Three ways to feed it are supported:

- a saved HTML snapshot: `new InvestingProvider({ snapshot })`, or the standalone `parseInvestingHtml(html)` with no network request at all
- your own proxy or mirror: `new InvestingProvider({ url })`
- a `loadHtml` callback if you fetch the page some other way (for example from a browser)

```ts
import { readFile } from 'node:fs/promises'
import { EconCalendar, InvestingProvider } from 'econ-calendar'

const snapshot = await readFile('./investing-calendar.html', 'utf8')
const calendar = new EconCalendar({ provider: new InvestingProvider({ snapshot }) })
const events = await calendar.events({ impact: ['high'], currencies: ['USD'] })
```

Times in a snapshot are wall-clock times in the timezone the page was rendered in. Investing.com varies that by region, so pass `timeZone` when your snapshot was not rendered in `America/New_York` (the default): `new InvestingProvider({ snapshot, timeZone: 'Europe/London' })`.

The data comes from the [Investing.com economic calendar](https://www.investing.com/economic-calendar) and is subject to the [Investing.com Terms and Conditions](https://www.investing.com/terms-and-conditions). Use it for your own analysis, keep the cache on (10 minutes by default), do not hammer the endpoint, and do not redistribute the data commercially. If Investing.com changes its markup, the parser returns fewer or no events instead of throwing; compare your snapshot with the [test fixture](./packages/core/test/fixtures/investing.html) before assuming there were no scheduled events.

Want another source? Implement `CalendarProvider` and pass it in:

```ts
import { EconCalendar, type CalendarProvider } from 'econ-calendar'

const myProvider: CalendarProvider = {
  name: 'my-source',
  async fetchEvents() {
    return [{ id: '1', title: 'NFP', currency: 'USD', country: 'United States', date: '2026-12-04T13:30:00Z', impact: 'high', forecast: '150K', previous: '119K', actual: null, source: 'my-source', url: null }]
  }
}

const calendar = new EconCalendar({ provider: myProvider })
```

Please respect the source's terms of service: keep the cache on (10 minutes by default), do not hammer the endpoint, and use your own provider for commercial redistribution.

## Packages

| Package | Description |
| --- | --- |
| [`econ-calendar`](./packages/core) | Scraper, normalization, filters, ICS, formatter, CLI |
| [`econ-calendar-bot`](./packages/bot) | Telegram bot with grouped alerts, digests, channels and per-chat settings |

## Release

Releases are automated: push a `v*` tag and the [release workflow](./.github/workflows/release.yml) publishes to npm with provenance. The one-time npm setup is described in [docs/RELEASING.md](./docs/RELEASING.md).

## Development

```bash
pnpm install
pnpm -r test        # 56 tests
pnpm -r typecheck
pnpm -r build
```

Node 20+ and pnpm 12 are required.

## Contributing

Issues and pull requests are welcome. Start with the [good first issues](https://github.com/abodjmal2004/econ-calendar/labels/good%20first%20issue), read [CONTRIBUTING.md](./CONTRIBUTING.md), and keep pull requests small and focused.

Ideas that would help a lot:

- More providers (Trading Economics, central bank calendars)
- A web dashboard or an RSS feed
- Weekly "what to watch" summary
- Charts of actual vs forecast

## License

[MIT](./LICENSE) © Abd Alrahman Shohada
