# econ-calendar-bot

Telegram bot that warns you before high-impact economic events.

Built on [`econ-calendar`](../core): the bot only adds reminders, digests and per-user settings, all data comes from the library.

## Features

- Reminder N minutes before the event, with 5 / 15 / 30 / 60 minute options
- Daily digest at a local hour you choose
- Impact filter (high / medium / low) and currency filter
- Mute for 30 minutes, 1 hour, 4 hours or until you unmute
- Arabic and English
- Custom emoji support: every icon can be replaced with a premium emoji id
- Multi-level inline keyboards, everything can be switched off
- JSON store, no database, no external services

## Run

```bash
cp ../../.env.example .env    # then put your BOT_TOKEN
pnpm install
pnpm build
pnpm start
```

Docker:

```bash
docker compose up -d --build
```

## Custom emoji

Create `data/emoji.json` with emoji ids from any premium sticker pack:

```json
{
  "high": "5368324170671202286",
  "bell": "5368324170671202286",
  "star": "5368324170671202286"
}
```

Keys are listed in [`src/emoji.ts`](./src/emoji.ts). Anything missing falls back to a unicode glyph, so the bot never breaks.

## Commands

See the table in the [root README](../../README.md#telegram-bot).

## Tests

```bash
pnpm test
```

Scheduler logic, store, keyboards and rendering are tested without a Telegram connection.
