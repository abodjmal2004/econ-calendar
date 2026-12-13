# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project adheres to [Semantic Versioning](https://semver.org).

## [Unreleased]

## [0.4.0] - 2026-12-13

Six pull requests from [@flaviomartil](https://github.com/flaviomartil), each rebased on
`main`, built, type-checked and tested before merging.

### Added

- RSS 2.0 output for any selection: `toRss()` in the core package and a CLI `--format rss`, with RFC 822 dates and stable GUIDs (#19).
- Investing.com as a second calendar source: HTML-snapshot or live fetch, optional on-disk cache, configurable timezone and URL (#21).
- Bot: weekly report on Sunday evening, `/weekly sun 18`, opt-in per chat (`weeklyEnabled` defaults to false) (#20).
- Bot: follow-up message with the actual value after a release, `/results_on` and `/results_off`, opt-in (#17).
- Admin panel: linked channels with their alert statistics (#16).
- CLI: configuration file support (#18).

### Fixed

- `pnpm -r lint` no longer fails on packages that do not define a lint script.
- The settings callback patterns accept every toggle, including the new ones.

## [0.3.0] - 2026-12-12

### Added

- CLI `--format csv` on `today`, `tomorrow`, `week` and `next`: export the filtered selection as spreadsheet-ready CSV, with dates and times in the display timezone, RFC 4180 quoting and empty fields for missing figures. Contributed by [@BernardoCarvajal](https://github.com/BernardoCarvajal) in #15.

## [0.2.0] - 2026-12-07

### Added

- Grouped per-currency alerts, channel/group support and pre-release reminders in the Telegram bot.

## [0.1.1] - 2026-12-07

### Added

- `EconCalendar.invalidate()` to drop the in-memory cache on demand (used by the bot's admin panel).

## [0.1.0] - 2026-12-07

### Added

- `econ-calendar` library: ForexFactory JSON feed and HTML table parsers, timezone-aware normalization, in-memory and on-disk cache, filters, ICS export and a Telegram-ready formatter.
- `econ-calendar` CLI: `today`, `tomorrow`, `week`, `next`, `ics`, `json` with impact/currency/search filters and timezone selection.
- `econ-calendar-bot` Telegram bot: reminders with configurable lead times, daily digest, impact and currency filters, mute, Arabic and English, custom emoji support, multi-level inline keyboards.
- Test suite with real fixtures, strict TypeScript, CI on Node 20/22/24.
