# econ-calendar

Economic calendar for traders: ForexFactory data as typed events, plus a CLI.

See the [root README](../../README.md) for the full documentation.

```bash
npm install econ-calendar
npx econ-calendar today --impact high --tz Asia/Amman
```

```ts
import { EconCalendar } from 'econ-calendar'

const calendar = new EconCalendar()
const events = await calendar.events({ impact: ['high'], currencies: ['USD'] })
```
