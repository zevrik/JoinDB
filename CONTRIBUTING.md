# Contributing to JoinDB

Thanks for helping improve JoinDB! Whether you are fixing a typo, reporting a bug, improving the UI, or adding a database engine feature, your contributions are welcome.

## How to contribute (PRs are welcome directly)

- **Small fixes, UI polish, docs, and bug fixes:** You can go straight ahead and open a **pull request** — no need to open an issue first.
- **Larger features or engine changes:** Opening a quick issue first helps avoid duplicate work and lets us align on the approach before you spend time coding.
- **Keep PRs focused:** One fix or feature per pull request makes review much faster.

## Local setup

1. **Fork** the repository on GitHub and clone your fork:

   ```bash
   git clone https://github.com/<your-username>/JoinDB.git
   cd JoinDB
   ```

2. **Install dependencies** using **Node 22+** (see [.nvmrc](.nvmrc)):

   ```bash
   npm install
   ```

3. **Run the app locally:**

   ```bash
   npm run dev
   ```

   Open <http://localhost:5173>. You do **not** need Firebase keys to work on the app — the home page and live workspace work out of the box. You only need `.env.local` (copied from [.env.example](.env.example)) if you are testing sign-in or Firestore saving.

## Pull request workflow

1. **Create a branch** from `main` using a descriptive name (`feat/...`, `fix/...`, `docs/...`, `refactor/...`):

   ```bash
   git checkout -b fix/schema-fk-label
   ```

2. **Make your changes** and add tests next to the files you edit (`thing.ts` and `thing.test.ts`).
3. **Run the full check suite** before opening your PR:

   ```bash
   npm run check
   ```

   This runs formatting (`prettier --check .`), linting (`oxlint`), type-checking (`tsc -b`), tests (`vitest run`), and the production build (`vite build`).
   If formatting fails, run `npm run format`. If linting has auto-fixable issues, run `npm run lint:fix`.

4. **Open a pull request against `main`:**
   - Fill out the [pull request template](.github/pull_request_template.md).
   - Link any related issue (e.g. `Closes #123`).
   - Attach a screenshot or short screen recording if your PR changes the UI.
   - Make sure your PR title and commits follow Conventional Commits (checked by CI).

## Guidelines for contributors

- **Keep `src/engine/` framework-free:** Code inside `src/engine/` is plain TypeScript so it runs cleanly inside Web Workers and Node tests. Do not import React, Zustand, or Firebase there.
- **Test query & engine changes thoroughly:** Cross-check query results against SQLite (`sql.js`) on the same data and verify the step log matches real execution.
- **Check both themes and reduced motion:** For UI changes, verify your change in dark and light themes and make sure animations respect `prefers-reduced-motion`.
- **Keep dependencies lean:** Avoid adding new npm packages unless necessary; if a PR introduces one, explain why in the PR description.
- **Never commit secrets:** Do not commit `.env`, `.env.local`, or service-account JSON files.

## Commit message & PR title format

JoinDB uses [Conventional Commits](https://www.conventionalcommits.org/):

```text
<type>(<scope>): <short summary in imperative mood, lower case, no period>
```

- **Types:** `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `style`, `build`, `ci`, `chore`, `revert`
- **Allowed scopes** (see [commitlint.config.js](commitlint.config.js)): `engine`, `workers`, `schema`, `data`, `theater`, `index-lab`, `plan`, `compare`, `optimizer`, `share`, `tx`, `normalize`, `ui`, `auth`, `deps`, `ci`, `docs`, `release`

Examples:

- `fix(schema): keep foreign key edge visible after table rename`
- `feat(theater): highlight matched rows during hash join`
- `docs(docs): clarify local setup in readme`

## Issues & security

- **Bugs & feature ideas:** Use the templates under [.github/ISSUE_TEMPLATE/](.github/ISSUE_TEMPLATE/).
- **Security vulnerabilities:** Please do **not** open a public issue — report them privately as described in [SECURITY.md](SECURITY.md).

## Code of conduct

Please follow our [Code of Conduct](CODE_OF_CONDUCT.md) when interacting in issues, pull requests, and discussions.
