# JoinDB: Project Roadmap

An interactive DBMS simulator. Build tables visually or paste SQL, generate data, run queries and watch them execute step by step, compare query costs, and optimize them.

Scope note: this plan covers the tool itself only. Lessons and learning content are out of scope for now.

---

## 1. Tech stack (all free)

| Need                           | Tool                             | Why                                    |
| ------------------------------ | -------------------------------- | -------------------------------------- |
| UI                             | React + Vite + TypeScript        | Fast and common                        |
| Animation                      | Motion (`motion/react`)          | Layout animations and sequences        |
| Canvas (ER diagram, plan tree) | React Flow (`@xyflow/react`)     | Draggable nodes and edges              |
| SQL parsing                    | `node-sql-parser`                | No need to write a parser              |
| Fake data                      | `@faker-js/faker`                | Names, emails, dates                   |
| Code editor                    | CodeMirror 6                     | Lighter than Monaco                    |
| State                          | Zustand                          | Simple                                 |
| Share-link compression         | `lz-string`                      | Small URLs                             |
| Login                          | Firebase Auth (Google + GitHub)  | Free on Spark plan                     |
| Saved projects                 | Firestore                        | Free tier is enough for text-only data |
| Hosting                        | Firebase Hosting                 | Free                                   |
| Result cross-check             | `sql.js` (SQLite in the browser) | Verify engine output                   |

**Key design choice:** never store generated data. Store only the schema, the generator settings and a **random seed**. The same seed always regenerates the same rows, so Firestore stays tiny and free.

## 2. Folder layout

```
joindb/
├── src/
│   ├── engine/      # parser, executor, step log (no React here)
│   ├── workers/     # runs engine and data generation off the main thread
│   ├── features/    # schema, data, theater, index-lab, compare, ...
│   ├── components/  # shared visuals
│   └── lib/         # firebase, share links
```

```
$ npm create vite@latest joindb -- --template react-ts
$ cd joindb
$ npm install motion @xyflow/react zustand node-sql-parser @faker-js/faker firebase lz-string
```

---

## 3. Phases

### Phase 0: Foundation (about 1 week)

- Project setup, Firebase Auth (Google and GitHub), protected routes
- Dark theme and design tokens
- Motion setup: page transitions, reduced-motion check
- Folder structure above

**Done when:** you can sign in, see an empty workspace, and the page transition animates.

### Phase 1: Schema Studio (about 2 weeks)

- Tables appear as cards on a canvas.
- Hover the last column row, a **+** slides in. Click it and a row expands with name, type, PK, FK, UNIQUE, NOT NULL and default.
- Paste SQL and tables appear with a pop-in animation.
- Two-way sync: editing a column updates the SQL panel, editing the SQL updates the cards. Changed lines flash briefly.
- FK relationships drawn as animated lines.
- Export the schema as SQL.

**Done when:** you can paste a 5-table schema, change a column, and see the generated `CREATE TABLE` update live.

### Phase 2: Data Forge (about 1.5 weeks)

- Row-count slider per table (10 to 1M) and a generator type per column (name, email, number range, date, pick from list).
- FK-aware order: parent tables fill first, so child rows always point to real parents.
- Skew control: even vs realistic distribution (a few popular values, many rare ones).
- Preview table with rows cascading in, plus a mini bar chart of each column's value distribution.
- Uses the seed, so the same settings give the same data.
- Generate in a Web Worker.

**Done when:** picking 10,000 rows gives a valid dataset in under a second.

### Phase 3: Engine and Query Theater (about 3 weeks)

The heart of JoinDB. The engine must really execute, and every step comes from real execution.

- Support `SELECT`, `WHERE`, `JOIN`, `ORDER BY`, `LIMIT` first. `GROUP BY` and aggregates after.
- The engine logs events as it works:

```ts
type Step =
  | { type: 'scan'; table: string; rowId: number; node: string }
  | { type: 'filter'; rowId: number; passed: boolean; node: string }
  | { type: 'probe'; index: string; key: unknown; node: string }
  | { type: 'match'; left: number; right: number; node: string }
  | { type: 'emit'; rowId: number; node: string }
```

- Theater view: tables on screen, a highlight moves row by row. Rows that fail the filter fade out, matched rows slide into the result table.
- Controls: play, pause, step forward, step back, speed, and a scrubber like a video timeline.
- Live cost counters (rows examined, comparisons).
- Animate only the first ~30 rows. For the rest, fast-forward the counters.
- Cross-check the final rows against `sql.js` during development.

**Done when:** a 3-table join plays step by step and its result matches SQLite's result.

### Phase 4: Index Lab and Plan Tree (about 2 weeks)

- Drag an index chip onto a column. The plan changes from Scan to Seek with a morph animation and the cost counter drops.
- Before/after view, plus the index's cost (extra storage, slower inserts).
- Plan tree: nodes like Scan, Filter, Join, Sort, Limit, with dots flowing along edges as rows move. Click a node to see rows in and out.

**Done when:** adding an index to a filtered column visibly cuts rows examined and the plan tree redraws.

### Phase 5: Compare Queries and Break-It Slider (about 1.5 weeks)

- Add 2 to 5 queries in tabs. Run all on the same data and show animated bars for steps, rows examined and comparisons. The winner gets highlighted.
- Break-it slider: drag row count from 1K to 10M and watch each query's cost curve climb on a live chart. For big sizes, project counts with the cost model instead of running everything.

**Done when:** you can compare 3 queries and drag the slider to see the slow one blow up.

> **MVP milestone:** Phases 0 to 5 (about 11 weeks). Ship here, then continue.

### Phase 6: Optimizer and Join Algorithms (about 2 weeks)

- Rule-based suggestions, each with a clear reason:
  - `SELECT *` when fewer columns are needed
  - a function wrapped around an indexed column (index cannot be used)
  - a subquery that can become a join
  - a filter that can move earlier
- Each suggestion shows the rewritten query. JoinDB runs both versions on your data to prove the results match and shows the step difference.
- Join algorithm switcher: nested loop, hash join and merge join on the same query, each with its own animation and counts.

**Done when:** pasting a slow query returns at least one verified faster rewrite.

### Phase 7: Save and Share (about 1 week)

Firestore model:

```
users/{uid}/projects/{id}  -> name, schemaJson, dataConfig (with seed), queries[], updatedAt
shared/{shortId}           -> snapshot, ownerUid, createdAt
```

- Security rules: users read and write only their own projects. Shared snapshots are readable by anyone, creatable only by signed-in users, never editable.
- Share link opens a read-only copy that can be forked.
- Export data as CSV and SQL inserts.

**Done when:** you share a link, open it in a private window, and see the same schema, data and queries.

### Phase 8: Transactions Playground (about 3 weeks)

- Two session panels side by side. Run statements in each and watch locks appear on rows as padlock icons.
- Isolation level selector, with dirty read, non-repeatable read and deadlock demos.
- Timeline at the bottom shows who waited for whom.
- Needs its own simulation engine, separate from the query engine.

**Done when:** in two sessions, the dirty read, non-repeatable read and deadlock demos each play out as the chosen isolation level predicts, every held lock shows as a padlock on its row, and the timeline shows who waited for whom.

### Phase 9: Normalization Helper and Polish (about 2 weeks)

- Detect functional dependencies in a table, then split it into normal forms with before/after tables animating apart.
- Performance pass (virtualized lists, workers), keyboard shortcuts, empty states, mobile layout.
- Landing page with a live demo.

**Done when:** a table splits into 3NF with before/after tables animating apart, every tab has an empty state and works on a phone-width screen, and a signed-out visitor sees a landing page with a live demo.

---

## 4. Motion and visuals guide

- `layout` prop for cards, rows and table reorders
- `AnimatePresence` for rows leaving (filtered out) and tables appearing
- Dots along paths for rows flowing through the plan tree
- One color language everywhere: scanned, matched, discarded
- Keep animations under about 400ms, except step playback
- Respect reduced-motion settings

## 5. Risks

1. **Phase 3 is the project.** If the engine's numbers are wrong, nothing else matters. Keep scope small and test against SQLite.
2. **Scope creep.** Ship after Phase 5, then add the rest.
3. **Firebase limits.** The free tier is generous, but check current limits when you build. Storing only seeds keeps usage very low.
4. **Big data in the browser.** Never animate millions of rows. Animate a sample, count the rest.

## 6. Timeline summary

| Milestone     | Phases | Approx. time (part-time) |
| ------------- | ------ | ------------------------ |
| MVP           | 0 to 5 | about 11 weeks           |
| Full platform | 0 to 9 | about 19 weeks           |

## 7. Feature checklist

- [ ] Firebase login (Google, GitHub)
- [ ] Click-to-add columns and paste-SQL table creation
- [ ] Two-way schema and SQL sync
- [ ] FK-aware data generator with seed and skew
- [ ] Step-by-step query theater with scrubber
- [ ] Index lab with scan vs seek
- [ ] Animated plan tree
- [ ] Compare 2 to 5 queries
- [ ] Break-it row-count slider
- [ ] Verified query optimizer suggestions
- [ ] Join algorithm switcher
- [ ] Save, share and fork links
- [ ] Transactions playground
- [ ] Normalization helper
