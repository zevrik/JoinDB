# AGENTS.md: rules for AI coding tools

This file is the single source of rules for every AI coding tool used on JoinDB (Claude Code, Cursor, Codex, Copilot and others). `CLAUDE.md` imports it. Change the rules here, not in tool-specific files.

JoinDB is an interactive DBMS simulator: build tables visually or paste SQL, generate data, run queries and watch them execute step by step, compare query costs, and optimize them. The plan is in [JoinDB-Roadmap.md](JoinDB-Roadmap.md). Read it before starting any feature.

## 1. Git: the human commits, the AI does not

- **Never** run `git commit`, `git push`, `git merge`, `git rebase`, `git reset --hard`, `git tag`, or `gh pr create` / `gh pr merge`. The maintainer commits and pushes every change themselves.
- Do not stage files (`git add`) unless asked in that same message.
- When a change is ready, stop and give a suggested commit message in the format below. Nothing more.
- Never add AI attribution (`Co-Authored-By`, "Generated with ...") to commits, PRs, code comments or docs.

### Commit message format: Conventional Commits

```
<type>(<scope>): <short summary in imperative mood, lower case, no period>
```

- **type:** `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `style`, `build`, `ci`, `chore`, `revert`
- **scope:** `engine`, `workers`, `schema`, `data`, `theater`, `index-lab`, `plan`, `compare`, `optimizer`, `share`, `tx`, `normalize`, `ui`, `auth`, `deps`, `ci`
- Example: `feat(engine): add hash join with step logging`
- commitlint enforces this format on every commit.

### Branches

- `main` is protected. Every change goes through a pull request with green CI.
- Branch names: `<type>/<short-kebab-description>`, for example `feat/phase-1-schema-studio` or `fix/engine-null-compare`.

## 2. Scope discipline

- Work **one roadmap phase at a time**. Do not start work from a later phase.
- A phase is done only when its **"Done when"** line in the roadmap is true.
- The MVP is Phases 0 to 5. Do not build Phases 6 to 9 before the MVP ships unless the maintainer asks.
- Lessons and learning content are out of scope.
- Do not add a dependency that is not in the roadmap's tech stack without asking first. Explain why it is needed and what it weighs.

## 3. Tech stack (fixed)

React + Vite + TypeScript, React Router (`react-router`), Motion (`motion/react`), React Flow (`@xyflow/react`), `node-sql-parser`, `@faker-js/faker`, CodeMirror 6, Zustand, `lz-string`, Firebase (Auth, Firestore, Hosting), `sql.js` for result cross-checks. Tooling: oxlint, Prettier, Vitest with Testing Library and jsdom, Husky, lint-staged, commitlint.

Component tests need `// @vitest-environment jsdom` as their first line; everything else runs in Node. Styling uses CSS Modules (`Thing.module.css` next to `Thing.tsx`).

## 4. Architecture rules

```
src/
├── engine/      # parser, executor, step log. Pure TypeScript.
├── workers/     # Web Workers: engine runs and data generation off the main thread
├── features/    # one folder per feature: schema, data, theater, index-lab, compare, ...
├── components/  # shared visual components
└── lib/         # firebase, share links, small utilities
```

- **`src/engine/` must not import React, Zustand, Firebase, Motion or anything from `features/`, `components/` or `lib/firebase`.** It is a pure, deterministic library that can run in a worker and in tests.
- Every engine step comes from real execution. Never fake or hard-code animation steps. The `Step` union in the roadmap is the contract between the engine and the UI.
- Heavy work (query execution over many rows, data generation) runs in `src/workers/`, never on the main thread.
- A feature folder owns its components, hooks and store slice. Features do not import each other's internals. Share code through `components/` or `lib/`.
- Never store generated rows. Store only the schema, the generator settings and the **seed**. The same seed must always produce the same rows.
- Animate at most about 30 rows. For larger inputs, animate a sample and fast-forward the counters.

## 5. Code style

Prettier formats and oxlint lints. Do not argue with them. Run `npm run format` and `npm run lint` before you finish.

- TypeScript `strict` with `noUncheckedIndexedAccess`. No `any`; use `unknown` and narrow it. No `@ts-ignore`; use `@ts-expect-error` with a reason only if unavoidable.
- No non-null `!` assertions in engine code. Handle the missing case.
- Prefer `type` over `interface`, unions over enums, and `as const` objects for fixed sets.
- Named exports only, except where a tool requires a default export.
- Function components only. Keep components under about 200 lines and split them when they grow.
- **Naming:** components `PascalCase.tsx`; hooks `useThing.ts`; other files `camelCase.ts`; types `PascalCase`; constants `SCREAMING_SNAKE_CASE`; feature folders `kebab-case`.
- Import order: external packages, then absolute app imports, then relative imports.
- Comments explain _why_, not _what_. No commented-out code.
- No `console.log` in committed code. Use `console.warn` or `console.error` only for real problems.

## 6. Testing

- Vitest. Test files sit next to the code: `thing.ts` and `thing.test.ts`.
- **Every engine change needs tests.** Query results must be cross-checked against `sql.js` (SQLite) on the same data.
- Test the step log as well as the final rows: the steps are what the user sees.
- Data generation tests must assert that the same seed gives identical output.
- Bug fixes start with a failing test that reproduces the bug.

## 7. UI and motion

- Dark theme with design tokens (CSS variables). No hard-coded colours in components.
- One colour language everywhere: **scanned**, **matched**, **discarded**.
- Keep animations under about 400 ms, except step playback.
- Respect `prefers-reduced-motion` in every animation.
- Use the Motion `layout` prop for cards, rows and reorders, and `AnimatePresence` for rows leaving and tables appearing.

## 8. Security and Firebase

- Never commit secrets. Firebase web config goes in `.env.local` as `VITE_FIREBASE_*` variables (see `.env.example`). Service-account keys never enter the repo; CI reads them from GitHub Secrets.
- Do not read or print `.env` files.
- Firestore rules: users read and write only `users/{uid}/...`. `shared/{id}` has the id of the project it shows: readable by anyone with the link, never listable, and created, updated or deleted only by that project's owner.
- Treat pasted SQL and share-link payloads as untrusted input: parse them, never `eval` them.

## 9. Commands

| Task               | Command                                         |
| ------------------ | ----------------------------------------------- |
| Dev server         | `npm run dev`                                   |
| Lint               | `npm run lint` (`npm run lint:fix` to auto-fix) |
| Format             | `npm run format` (`npm run format:check` in CI) |
| Type-check         | `npm run typecheck`                             |
| Tests              | `npm test` (`npm run test:watch` while working) |
| Production build   | `npm run build`                                 |
| Everything CI runs | `npm run check`                                 |

## 10. Definition of done for any change

1. `npm run check` passes: format, lint, type-check, tests and build.
2. New behaviour has tests; engine changes are cross-checked against SQLite.
3. No new dependencies or files outside the agreed scope.
4. You gave a short summary of what changed and a suggested Conventional Commit message, and did **not** commit.
