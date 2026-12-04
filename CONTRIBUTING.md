# Contributing to ServeIQ

Thanks for helping improve ServeIQ. This document covers everything you need to
go from a fresh clone to a reviewed pull request.

## Ground rules

- Follow the [Code of Conduct](./CODE_OF_CONDUCT.md).
- **Do not open public issues for security problems.** Use the private report
  flow in [SECURITY.md](./SECURITY.md).
- Contributions are licensed under the project's [MIT license](./LICENSE).

## Set up your machine

```bash
git clone https://github.com/khawajaacode/restaurantmanagementsystem.git
cd restaurantmanagementsystem
corepack enable
pnpm install --frozen-lockfile
cp .env.example .env.local
```

Fill in `.env.local`:

- `MONGODB_URI` — point it at your local container or Atlas cluster.
- `NEXTAUTH_SECRET` — generate one with `openssl rand -base64 32`.
- `NEXTAUTH_URL` and `NEXT_PUBLIC_SITE_URL` — `http://localhost:3000`.

Start MongoDB and seed demo data:

```bash
docker compose up -d
pnpm db:seed
pnpm dev
```

`pnpm dev` serves http://localhost:3000. Demo logins: `empire` / `Demo@1234`
(admin) and `empire-kitchen` / `Kitchen@123` (kitchen).

**Never commit `.env.local`, API keys, customer data, or database dumps.**

## Before you open a pull request

```bash
pnpm test
pnpm check
pnpm exec tsc --noEmit
pnpm build
```

- `pnpm check` runs Biome/Ultracite. Do not disable rules to silence them.
- Add or update tests for any non-trivial logic (API routes, helpers, state
  transitions). Use the existing `*.test.ts` pattern next to the code.
- Keep one pull request per issue. Small PRs get reviewed faster.

## Branches and commits

Branch from `main` using a short prefix:

```text
feat/kitchen-filters
fix/stock-release-session
docs/contributing-guide
```

Commit messages follow the style already in this repo (`feat:`, `fix:`,
`docs:`, `chore:`, `refactor:`):

```text
fix: pass transaction session to stock release
```

## Pick an issue

1. Find an issue labelled `good first issue` or `help wanted`.
2. Comment "I'd like to work on this" so nobody duplicates your work.
3. If no issue exists, open one first for anything larger than a typo.

The [system audit](./SYSTEM_AUDIT_REPORT.md) lists known problems with file
and line references; several are deliberately left as starter tasks.

## Pull request process

1. Push your branch to your fork and open a PR against `main`.
2. Fill in the PR template: what changed, which issue it closes, how you tested.
3. CI must pass (`build-and-test`). A maintainer reviews before merge.
4. Expect feedback within a couple of days; please respond to review comments.
5. Maintainer squash-merges and deletes the branch.

## Code conventions

- TypeScript, Next.js App Router, React 19; server components by default,
  `"use client"` only where hooks or browser APIs are needed.
- SCSS lives next to its component (`Component.tsx` + `component.scss`).
- Use existing helpers before adding new ones (`src/utils/**`).
- Add a short comment only when the reason is not obvious from the code.

By contributing you agree that your contribution is licensed under MIT.
