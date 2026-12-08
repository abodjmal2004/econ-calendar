# Reading a saved ForexFactory calendar page

Use `parseForexFactoryHtml` for saved HTML snapshots. It parses the classic calendar table from a string without making a network request or executing JavaScript. The provider still uses the weekly JSON feed by default; `useHtmlFallback` asks it to fetch and merge an additional HTML result.

## Markup the parser reads

| Input | Used for | If missing or not recognized |
| --- | --- | --- |
| A `<tr>` with a double-quoted class attribute containing `calendar__row` | One candidate event | Row is not considered. |
| `<td>` matching `calendar__currency` | Currency; trimmed and uppercased | Row is skipped when the result is missing, not three ASCII letters, or the `XXX` sentinel. This is a shape check, not a lookup of ISO currency codes. |
| `calendar__event-title`, followed by text ending in `</span>`, `</a>` or `</td>`; otherwise the `calendar__event` cell | Event title, cleaned of markup | Row is skipped if the selected text is empty. |
| Double-quoted `data-event-datetime="YYYY/MM/DD HH:mm:ss"` within the row | Local event time | Row is skipped when the attribute is absent or the value does not match that shape. The parser does not infer a date or time from visible text. |
| `icon--ff-impact-red`, `-ora`, `-yel`, `-gry`, `-blu` (same prefix) | High, medium, low, low and holiday, respectively | Impact is `unknown`. |
| `<td>` matching `calendar__forecast`, `calendar__previous` or `calendar__actual` | Forecast, previous and actual values as cleaned strings | The missing or empty value is `null`. |

The timestamp is interpreted as wall-clock time in `America/New_York` by default and converted to a UTC ISO string. Pass the page's actual IANA timezone as `timeZone` if it was saved with a different calendar timezone. This is not the timezone of the machine running the parser. Results are sorted by UTC time, use source `forexfactory-html` unless you pass `source`, and do not include a detail URL.

## Offline example

Run this from a project with `econ-calendar` installed:

```js
import { readFile } from 'node:fs/promises'
import { parseForexFactoryHtml } from 'econ-calendar'

const html = await readFile('./calendar.html', 'utf8')
const events = parseForexFactoryHtml(html, { timeZone: 'America/New_York' })
console.table(events.map(({ date, currency, title, impact }) => ({ date, currency, title, impact })))
```

In a checkout, the [saved test fixture](../packages/core/test/fixtures/ff.html) is suitable for trying the example. After building `packages/core`, use `./packages/core/dist/index.js` as the import and the fixture path in place of `./calendar.html`.

## If a saved page returns no events

This parser matches markup patterns, not the rendered browser DOM. A markup change, a loading shell, a different quoting style for the required attributes, or an unrelated response saved as HTML can yield fewer events or an empty array without an exception. For a known nonempty calendar, compare the snapshot with the fixture before assuming there were no scheduled events. If upstream changed its markup, report the discrepancy with a small saved fixture and the expected result.
