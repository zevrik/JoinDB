# CLAUDE.md

All project rules live in AGENTS.md so every AI tool follows the same rules:

@AGENTS.md

## Claude Code specifics

- `.claude/settings.json` blocks `git commit`, `git push` and `gh pr create/merge` for Claude, turns off commit and PR attribution, and blocks reading `.env` files. Do not try to work around these blocks.
- Do not use `/ship` or `/steward`: they commit and push.
- Before handing work back, it is fine to run `/code-review` or `/security-review` on the uncommitted diff.
- Personal overrides go in `.claude/settings.local.json` (git-ignored), not in `.claude/settings.json`.
