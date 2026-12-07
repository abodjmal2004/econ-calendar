# Launch kit

Ready-to-paste posts for the first promotion push. Replace nothing except the optional personal line at the top.

## Reddit — r/Forex

**Title:** I built an open-source economic calendar that groups alerts per currency (library + Telegram bot)

**Body:**

Every trader knows the problem: NFP, unemployment and average hourly earnings land at the same minute, and you get three separate notifications that you have to read while the candle is already moving.

So I built `econ-calendar`: a small TypeScript library that pulls the ForexFactory weekly feed (with an HTML parser as a fallback), normalizes everything into one event shape, converts times safely across DST, and exports to JSON/ICS. On top of it there is a Telegram bot that sends one grouped alert per currency:

```
🚨 #تنبيه :

💵 أخبار الدولار الأمريكي المهمة بعد 5 دقائق .. 🇺🇸

🟥 Nonfarm Payrolls
🟥 Unemployment Rate

⬅️ بعد 5 دقائق .. 🔥
🕒 التوقيت: 16:30 · Asia/Amman
📊 التوقع: 180K · السابق: 150K
```

What is inside:

- Zero-dependency parsers, tested against real fixtures
- Filters by impact, currency, date range and search text
- `toIcs()` so the week lands in Google/Apple Calendar
- A CLI: `npx econ-calendar week --impact high --currency USD --tz Asia/Amman`
- A Telegram bot with reminders (5/15/30/60 min), daily digest, mute, Arabic/English, and channel support: add it as an admin and it alerts your channel on its own

It is MIT licensed. The library is on npm as `econ-calendar`, the bot source is in the same monorepo, and issues labelled `good first issue` are open if you want to add another provider (Investing, TradingView, your broker).

Repo: https://github.com/abodjmal2004/econ-calendar
npm: https://www.npmjs.com/package/econ-calendar

Feedback on the event model and the alert format is very welcome — especially from people who run signal channels.

## Reddit — r/algotrading

**Title:** Open-source economic calendar library (TypeScript) with a normalized event schema and ICS export

**Body:**

Sharing a library I maintain for anyone whose strategy reacts to macro releases. The annoying part of economic calendars is never the data, it is the shape: every source returns different field names, different time zones, and different impact labels.

`econ-calendar` gives you one schema:

```ts
import { EconCalendar } from 'econ-calendar'

const calendar = new EconCalendar()
const events = await calendar.upcoming(7)
const high = events.filter(e => e.impact === 'high' && e.currency === 'USD')
console.log(high[0].date, high[0].forecast, high[0].previous)
```

- `events({ from, to, impact, currencies, search })`, `next(n)`, `groupByDay()`
- DST-safe `zonedTimeToUtc`, so a 13:30 UTC release stays correct across the year
- Disk cache with TTL, `invalidate()` for manual refresh
- `CalendarProvider` interface: plug in any source in ~20 lines
- ICS export for backtest sanity checks and manual review

npm: `npm i econ-calendar` · repo: https://github.com/abodjmal2004/econ-calendar

If you trade news events, I would love to hear which fields you actually use (revised previous? consensus range? revision flag?) so the schema covers real strategies.

## dev.to

**Title:** Building an economic calendar library that traders can actually use

Cover: why the ForexFactory feed is the pragmatic source, the normalized schema, DST pitfalls, grouped alerts as a product decision, channel support in Telegram, and how the test suite mocks HTTP with fixtures. End with a call for providers and `good first issue` links.

## X / Twitter thread

1. Economic calendars are a data problem disguised as a UI problem. I open-sourced mine: one schema, filters, ICS, CLI, and a Telegram bot that sends one grouped alert per currency. 🧵
2. The feed: ForexFactory's weekly JSON, plus an HTML parser fallback. Cached for 10 minutes, DST-safe conversion, tested against real fixtures.
3. `npx econ-calendar week --impact high --currency USD` → your week, in your timezone.
4. The bot groups NFP + unemployment + wages into one message instead of three. Add it as a channel admin and it alerts the channel on its own.
5. MIT, TypeScript, zero runtime dependencies. `good first issue` labels are open for new providers. Repo: github.com/abodjmal2004/econ-calendar

## Telegram channel post (Arabic)

📊 **مكتبة تقويم اقتصادي مفتوحة المصدر + بوت تنبيهات**

بدل ما يوصلك ثلاث تنبيهات بنفس الدقيقة، البوت بيجمع أخبار العملة الوحدة برسالة وحدة: الوقت، التأثير، التوقع والسابق.

- مكتبة TypeScript: جلب، فلترة، تحويل توقيت آمن، تصدير ICS
- CLI: `npx econ-calendar week --impact high`
- بوت تليجرام: تنبيه قبل 5/15/30/60 دقيقة، ملخص يومي، عربي/إنجليزي، ودعم القنوات
- ترخيص MIT، والتطوير مفتوح للمساهمين

https://github.com/abodjmal2004/econ-calendar

## Checklist

- [ ] Post on r/Forex (read the subreddit self-promotion rules first)
- [ ] Post on r/algotrading
- [ ] Publish the dev.to article
- [ ] Post the X thread and pin it
- [ ] Share in 2–3 Telegram trading groups where links are allowed
- [ ] Reply to every comment within the first day
