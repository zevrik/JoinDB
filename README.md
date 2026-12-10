# JoinDB

An interactive DBMS simulator. Build tables visually or paste SQL, generate data, run queries and watch them execute step by step, compare query costs, and optimize them.

> **Status:** Phase 0 (foundation). See the [roadmap](JoinDB-Roadmap.md) for the full plan.

## Tech stack

React, Vite and TypeScript · React Router · Motion · React Flow · `node-sql-parser` · Faker · CodeMirror 6 · Zustand · `lz-string` · Firebase (Auth, Firestore, Hosting) · `sql.js` for result cross-checks.

Tooling: oxlint · Prettier · Vitest + Testing Library · Husky · lint-staged · commitlint · GitHub Actions.

## Getting started

Requires Node 22 (see `.nvmrc`).

```bash
git clone https://github.com/zevrik/JoinDB.git
cd JoinDB
npm install
cp .env.example .env.local   # then fill in your Firebase web config
npm run dev
```

## Scripts

| Command                           | What it does                                                 |
| --------------------------------- | ------------------------------------------------------------ |
| `npm run dev`                     | Start the dev server                                         |
| `npm run build`                   | Type-check and build for production into `dist/`             |
| `npm run preview`                 | Serve the production build locally                           |
| `npm run lint` / `lint:fix`       | Lint with oxlint                                             |
| `npm run format` / `format:check` | Format with Prettier                                         |
| `npm run typecheck`               | Type-check without building                                  |
| `npm test` / `test:watch`         | Run Vitest                                                   |
| `npm run check`                   | Everything CI runs: format, lint, type-check, test and build |

## Project structure

```
src/
├── engine/      # parser, executor, step log (pure TypeScript, no React)
├── workers/     # Web Workers for the engine and data generation
├── features/    # schema, data, theater, index-lab, compare, ...
├── components/  # shared visual components
└── lib/         # firebase, share links, utilities
```

## How we work

- **Rules for people and AI tools** are in [AGENTS.md](AGENTS.md). `CLAUDE.md` imports it for Claude Code.
- **Branches:** `main` is protected. Work on `feat/...`, `fix/...` or `chore/...` branches and open a pull request.
- **Commits** follow [Conventional Commits](https://www.conventionalcommits.org/), for example `feat(engine): add hash join`. A Git hook checks the message, and another formats and lints staged files.
- **CI** runs format, lint, type-check, tests and build on every pull request. It must pass before merging.
- **AI tools write code. They never commit or push:** the maintainer reviews every diff and commits it.

## Deployment

Firebase Hosting through GitHub Actions ([.github/workflows/deploy.yml](.github/workflows/deploy.yml)):

- Every pull request gets a preview URL, which expires after 7 days.
- Every push to `main` deploys to production.

The deploy jobs are skipped until these are set in **GitHub > Settings > Secrets and variables > Actions**:

| Name                                                                                                                                              | Kind      | Value                                                           |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | --------------------------------------------------------------- |
| `FIREBASE_SERVICE_ACCOUNT`                                                                                                                        | Secret    | Service-account JSON with the Firebase Hosting Admin role       |
| `FIREBASE_PROJECT_ID`                                                                                                                             | Variable  | Your Firebase project ID                                        |
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID` | Variables | Firebase web app config (it is public in the built site anyway) |

`firebase init hosting:github` can create the service account and secret for you.

### Firestore

Saved projects and share links live in Firestore. The workflow deploys Hosting only, so deploy the security rules in [firestore.rules](firestore.rules) yourself whenever they change:

```
firebase deploy --only firestore:rules
```

Create the Firestore database in the Firebase console first (Native mode). Users can read and write only `users/{uid}/projects/...`; `shared/{id}` documents use the id of the project they show: anyone with the link can open one, and only the project's owner can create, update or delete it. Documents hold the schema, generator settings, seed, indexes and queries as JSON text, never generated rows.

## Security

See [SECURITY.md](SECURITY.md) for how to report a vulnerability.
