# Contributing to econ-calendar

Thanks for taking the time to contribute. This project is small on purpose: every addition should make the calendar easier to use, not bigger for the sake of it.

## Setup

```bash
git clone https://github.com/abodjmal2004/econ-calendar.git
cd econ-calendar
pnpm install
pnpm -r build
pnpm -r test
```

Requirements: Node 20+ and pnpm 12. Tests use real ForexFactory fixtures, so they run offline.

## Project layout

```
packages/core    library, providers, ICS, formatter, CLI
packages/bot     Telegram bot built on the library
```

## Workflow

1. Open an issue (or comment on an existing one) before large changes.
2. Create a branch: `feat/provider-investing`, `fix/dst-offset`, `docs/readme`.
3. Write a test for every bug fix and every parser change.
4. Run `pnpm -r test`, `pnpm -r typecheck`, `pnpm -r build` before pushing.
5. Open a pull request and describe what changed and why.

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `docs:`, `test:`, `chore:`.

## Adding a provider

A provider is one object:

```ts
export interface CalendarProvider {
  readonly name: string
  fetchEvents(context?: ProviderContext): Promise<EconomicEvent[]>
}
```

Guidelines:

- Return UTC ISO timestamps, never local wall-clock strings.
- Reuse `fetchText` from `src/http.ts` so caching and retries behave the same.
- Skip malformed rows instead of throwing; one bad row must not break the week.
- Add a fixture under `packages/core/test/fixtures` and a parser test.
- Document where the data comes from and its terms of service.

## Code style

- TypeScript strict mode, no `any` in new code.
- No runtime dependencies in the core unless there is no reasonable alternative.
- Keep functions small and pure where possible; the scheduler logic in the bot must stay testable without Telegram.

## Reporting bugs

Include:

- The command or snippet you ran
- The output you got and what you expected
- Node version and operating system

If the bug involves wrong times, include your timezone (`Intl.DateTimeFormat().resolvedOptions().timeZone`).

## Code of Conduct

This project follows the [Contributor Covenant](./CODE_OF_CONDUCT.md). Be kind, assume good intent, and keep discussions about the code.
