<div align="center">

<a href="https://joindb.nisargvekariya.me/">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/logo-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="public/logo-light.svg" />
    <img alt="JoinDB" src="public/logo-light.svg" width="280" />
  </picture>
</a>

### See how a database really works.

An interactive DBMS simulator. Build tables visually or paste SQL, generate realistic rows,<br />
then watch every query run step by step: joins, indexes, locks and normal forms included.

[![Live site](https://img.shields.io/badge/live-joindb.nisargvekariya.me-7c5cff?style=for-the-badge&logo=vercel&logoColor=white)](https://joindb.nisargvekariya.me/)

[![CI](https://github.com/zevrik/JoinDB/actions/workflows/ci.yml/badge.svg)](https://github.com/zevrik/JoinDB/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-7c5cff.svg)](LICENSE)
![React 19](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-Auth%20%2B%20Firestore-ffca28?logo=firebase&logoColor=black)
![Vitest](https://img.shields.io/badge/tested%20with-Vitest-6e9f18?logo=vitest&logoColor=white)

[**Open the app**](https://joindb.nisargvekariya.me/) ·
[Features](#features) ·
[Getting started](#getting-started) ·
[Contributing](#contributing) ·
[Deploy on Vercel](#deploy-on-vercel) ·
[Roadmap](JoinDB-Roadmap.md)

<br />

<a href="https://joindb.nisargvekariya.me/">
  <img alt="A 30-second tour of JoinDB: schema, data, queries, compare, optimizer, transactions and normalization" src="docs/joindb-demo-enhanced.gif" width="75%" />
</a>

</div>

## Why JoinDB

Most database tools show you the answer. JoinDB shows you **how the answer was found**.

- **Nothing is pre-recorded.** Every highlight, counter and animation comes from a real run of JoinDB's own query engine on your data.
- **Checked against SQLite.** The engine's results are cross-checked with `sql.js` (SQLite compiled to WebAssembly) in the test suite.
- **One colour language.** Rows are always <kbd>scanned</kbd>, <kbd>matched</kbd> or <kbd>discarded</kbd>, in every view.
- **Reproducible data.** Generated rows are never stored, only the schema, the generator settings and a seed. The same seed always gives the same rows.
- **Runs in your browser.** Heavy work happens in Web Workers, so the page stays responsive with thousands of rows.

## Features

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🧱 Schema Studio</h3>
      Tables as cards on a canvas, foreign keys as lines between them. Edit a column and the SQL updates; paste <code>CREATE TABLE</code> and the cards appear. Export the schema as <code>.sql</code>.
    </td>
    <td width="50%" valign="top">
      <h3>🎲 Data Forge</h3>
      Realistic rows per table with a generator for each column, parent tables filled before children, an even or skewed distribution, and a chart of every column's values.
    </td>
  </tr>
  <tr>
    <td><img alt="Schema Studio: five table cards with foreign keys and the generated SQL" src="docs/screenshots/schema.webp" /></td>
    <td><img alt="Data Forge: generated rows with column distribution charts" src="docs/screenshots/data.webp" /></td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>▶️ Query Theater and Index Lab</h3>
      Run a query and watch it execute row by row: a plan tree with rows flowing along its edges, live counters, a scrubber, and nested loop, hash or merge join. Drop an index on a column and see the plan change.
    </td>
    <td width="50%" valign="top">
      <h3>📊 Compare queries</h3>
      Run up to five queries on the same rows, see which does the least work, then drag the <em>Break it</em> slider to 10 million rows and watch the slow one take off.
    </td>
  </tr>
  <tr>
    <td><img alt="Query Theater: plan tree, cost counters and rows being scanned and matched" src="docs/screenshots/queries.webp" /></td>
    <td><img alt="Compare: cost bars for three queries and a chart of cost as the data grows" src="docs/screenshots/compare.webp" /></td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>⚡ Optimizer</h3>
      Rule-based rewrites, each with a plain-language reason. Every rewrite runs next to your query and counts as faster only when both return the same rows.
    </td>
    <td width="50%" valign="top">
      <h3>🔒 Transactions Playground</h3>
      Two sessions side by side, padlocks on locked rows, four isolation levels, and demos of dirty reads, non-repeatable reads and deadlocks on a shared timeline.
    </td>
  </tr>
  <tr>
    <td><img alt="Optimizer: a verified rewrite that does ten times less work" src="docs/screenshots/optimize.webp" /></td>
    <td><img alt="Transactions: two sessions ending in a deadlock" src="docs/screenshots/transactions.webp" /></td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🧩 Normalization helper</h3>
      Finds the functional dependencies in a table and splits it into 2NF, 3NF or BCNF, one dependency at a time.
    </td>
    <td width="50%" valign="top">
      <h3>💾 Your projects</h3>
      Sign in with Google or GitHub. Every project is saved to your account with its own URL, so a refresh opens it again. Light and dark themes included.
    </td>
  </tr>
  <tr>
    <td><img alt="Normalize: a table split into third normal form" src="docs/screenshots/normalize.webp" /></td>
    <td><img alt="Dashboard: a list of saved projects" src="docs/screenshots/dashboard.webp" /></td>
  </tr>
</table>

> [!NOTE]
> Share links are switched off for now. The code is still in place behind the `SHARING_ENABLED` flag in [src/lib/featureFlags.ts](src/lib/featureFlags.ts).

### Light and dark themes

<table>
  <tr>
    <td width="50%"><img alt="The JoinDB home page in the dark theme" src="docs/screenshots/home-dark.webp" /></td>
    <td width="50%"><img alt="The JoinDB home page in the light theme" src="docs/screenshots/home-light.webp" /></td>
  </tr>
</table>

## How it works

```mermaid
flowchart LR
  UI["React UI<br/>(features/*)"] -- "query + seed" --> W["Web Worker"]
  W --> E["Engine<br/>parser · executor · step log"]
  E -- "Step[]" --> UI
  E -. "tests: same rows?" .-> S[("sql.js<br/>SQLite")]
  UI -- "schema, settings, seed" --> F[("Firestore<br/>users/{uid}/projects")]
```

The engine in [src/engine/](src/engine/) is plain TypeScript with no React or Firebase imports, so it runs in a worker and in tests. While it executes a query it records **steps** (`scan`, `filter`, `probe`, `match`, `emit`), and the UI plays those steps back. Views animate about 30 rows and fast-forward the counters for the rest.

## Tech stack

|             |                                                                                                       |
| ----------- | ----------------------------------------------------------------------------------------------------- |
| **App**     | React 19, Vite, TypeScript (strict), React Router, Zustand                                            |
| **Visuals** | Motion, React Flow, CodeMirror 6, CSS Modules with design tokens                                      |
| **Engine**  | `node-sql-parser`, a custom executor with a step log, `@faker-js/faker` for seeded data               |
| **Backend** | Firebase Auth (Google, GitHub) and Firestore                                                          |
| **Quality** | Vitest with Testing Library and jsdom, `sql.js` cross-checks, oxlint, Prettier, Husky, commitlint     |
| **Hosting** | Vercel at [joindb.nisargvekariya.me](https://joindb.nisargvekariya.me/), Firebase Hosting as fallback |

## Getting started

Requires **Node 22** (see [.nvmrc](.nvmrc)).

```bash
git clone https://github.com/zevrik/JoinDB.git
cd JoinDB
npm install
cp .env.example .env.local   # then fill in your Firebase web config
npm run dev
```

Open <http://localhost:5173>. Without Firebase config the home page and live demo still work; signing in needs the `VITE_FIREBASE_*` values.

### Scripts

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

### Project structure

```
src/
├── engine/      # parser, executor, step log (pure TypeScript, no React)
├── workers/     # Web Workers for the engine and data generation
├── features/    # schema, data, theater, index-lab, compare, optimizer,
│                # transactions, normalize, projects, workspace, landing, auth
├── components/  # shared visual components (layout, footer, theme toggle, ...)
└── lib/         # firebase, projects repository, theme, feature flags
docs/screenshots # the images in this README
```

## Deploy on Vercel

The production site is **<https://joindb.nisargvekariya.me/>**. [vercel.json](vercel.json) holds the whole setup:

- **Build:** `npm ci`, then `npm run build`, serving `dist/`.
- **Routing:** every path falls back to `index.html`, so links like `/projects/<id>` survive a refresh.
- **Caching:** hashed files in `/assets/` are cached for a year.
- **Headers:** `nosniff`, a strict referrer policy, `X-Frame-Options: DENY` and a locked-down `Permissions-Policy`. There is no `Cross-Origin-Opener-Policy`, because Firebase sign-in opens a popup.

To set it up:

1. **Import** the repository at [vercel.com/new](https://vercel.com/new). The settings come from `vercel.json`.
2. **Environment variables** (Production and Preview): `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`. Vite builds them into the page, so redeploy after changing them.
3. **Domain:** in _Project > Settings > Domains_ add `joindb.nisargvekariya.me`, then create the DNS record Vercel shows (a `CNAME` for `joindb`).
4. **Firebase:** in _Authentication > Settings > Authorized domains_ add `joindb.nisargvekariya.me` (and your `*.vercel.app` preview domain if you want sign-in on previews).
5. **Firestore rules:** publish [firestore.rules](firestore.rules) with `firebase deploy --only firestore:rules`.

### Firestore

Create the Firestore database in the Firebase console first (Native mode). Users can read and write only `users/{uid}/projects/...`. `shared/{id}` documents use the id of the project they show: anyone with the link can open one, and only the project's owner can create, update or delete it. Documents hold the schema, generator settings, seed, indexes and queries as JSON text, never generated rows. Deploy the rules yourself whenever they change:

```bash
firebase deploy --only firestore:rules
```

<details>
<summary><strong>Alternative: Firebase Hosting through GitHub Actions</strong></summary>

<br />

[.github/workflows/deploy.yml](.github/workflows/deploy.yml) can deploy to Firebase Hosting instead:

- Every pull request gets a preview URL, which expires after 7 days.
- Every push to `main` deploys to production.

The deploy jobs are skipped until these are set in **GitHub > Settings > Secrets and variables > Actions**:

| Name                                                                                                                                              | Kind      | Value                                                           |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | --------------------------------------------------------------- |
| `FIREBASE_SERVICE_ACCOUNT`                                                                                                                        | Secret    | Service-account JSON with the Firebase Hosting Admin role       |
| `FIREBASE_PROJECT_ID`                                                                                                                             | Variable  | Your Firebase project ID                                        |
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID` | Variables | Firebase web app config (it is public in the built site anyway) |

`firebase init hosting:github` can create the service account and secret for you.

</details>

## How we work

- **Rules for people and AI tools** are in [AGENTS.md](AGENTS.md). `CLAUDE.md` imports it for Claude Code.
- **Branches:** `main` is protected. Work on `feat/...`, `fix/...` or `chore/...` branches and open a pull request.
- **Commits** follow [Conventional Commits](https://www.conventionalcommits.org/), for example `feat(engine): add hash join`. A Git hook checks the message, and another formats and lints staged files.
- **CI** runs format, lint, type-check, tests and build on every pull request. It must pass before merging.
- **AI tools write code. They never commit or push:** the maintainer reviews every diff and commits it.

## Contributing

Contributions, bug reports, and feature ideas are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) for local setup, architecture guidelines, Conventional Commit rules, and how to open a pull request, as well as our [Code of Conduct](CODE_OF_CONDUCT.md).

## Security

See [SECURITY.md](SECURITY.md) for how to report a vulnerability.

## License

JoinDB is open-source software licensed under the [MIT License](LICENSE).

<div align="center">
<br />
<sub>Every step comes from a real run of the engine. Nothing is pre-recorded.</sub>
</div>
