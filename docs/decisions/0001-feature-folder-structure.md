# 0001: Feature folder structure

- **Status:** accepted (move done on branch `restructure/folder-structure`; merge pending the owner's device checks)
- **Date:** 2026-12-10
- **Plan:** [docs/architecture/folder-structure.md](../architecture/folder-structure.md) · **Record:** [docs/architecture/migration-log.md](../architecture/migration-log.md)

## What changed

`src/` moved from type folders (`screens/`, `components/`, `services/`, `utils/`, `types/`) to areas with fixed import directions:

| Folder | Holds | May import |
|---|---|---|
| `app/` | Expo Router routes, one-line re-exports | `features/` (index.ts) |
| `features/<x>/` | screens + components of one product area, public `index.ts` | `core/`, `infrastructure/`, `shared/`, `store/`, other features' `index.ts` |
| `core/` | pure TypeScript business logic + its tests, domain types | only `core/` (relative imports) |
| `infrastructure/` | Supabase client + repositories, sync scheduler, OCR, share-image, assistant | `core/`, `store/`, `config/`, never `features/` / `app/` or UI (`shared/components/`, `desktop/`; see [0002](0002-rule-amendments-after-review.md)) |
| `shared/` | code used by 2+ features or by `app/` layouts | |
| `desktop/` | all desktop-only web UI, one lazy chunk | features' `index.ts` (features never import `desktop/`) |
| `demo/`, `config/`, `test-utils/`, `store/` | demo data (one entry point), env, test tooling, global store | |

ESLint enforces the directions as errors (`import/no-restricted-paths` on resolved paths, plus package bans; see [0002](0002-rule-amendments-after-review.md)). The rules are in `AGENTS.md`.

## Why

- Find code by product area, not by file type; one feature's changes stay in one folder.
- Keep the money / splitting / balance logic pure and testable, and in one place for every platform.
- One place that talks to Supabase (repositories) makes RLS-relevant code easy to review.
- Desktop web stays a separate lazy chunk, so the mobile bundle doesn't pay for it.

## How

Moves only (`git mv`), with imports rewritten by script; no logic changes. Every commit passed lint, `tsc`, 139 unit tests, 271 DB checks and the web build. Details: migration log.

## Left for follow-ups

See the follow-up lists in the plan (Part 5) and the migration log. In short: the `Money` type and split strategies, the outbox (Rule 8), CI, the `(auth)` route group, the `account` → `profile` rename, demo-data isolation, the 3 Supabase calls in `infrastructure/assistant`, the 7 `eslint-disable` lines (each with a reason), `Platform.OS` branches in callers, and the Part 6 files marked `*`.
