# Contributing to Ngomten

Thanks for helping! Issues and pull requests may be written in English or Bahasa Indonesia.

## Before you start

- For anything bigger than a small fix, open an issue first so we can agree on the approach.
- Set up a local instance with the [quick start](README.md#quick-start-local) or the longer
  [local guide](docs/local-pull-and-run.md). Use a throwaway database: some tests write to it.

## Making a change

- **UI:** read [`DESIGN.md`](DESIGN.md) before touching a screen and follow it. If you add or change
  a pattern, update `DESIGN.md` in the same pull request. Check new screens at 375, 768 and 1440 px
  wide, in light and dark mode. Interface copy is in Bahasa Indonesia.
- **Database:** schema lives in `packages/database/src/schema`; add a numbered SQL migration in
  `packages/database/drizzle/`. A new built-in template also needs an entry in
  `packages/database/seeds/templates.json` (a test checks this).
- **Tests:** add or update tests in `tests/` for behaviour you change.

## Checks

```bash
bun run test
```

```bash
cd apps/web && bun run check
```

`bun run check` must report 0 errors and 0 warnings. CI runs the same checks on every pull request.

## Pull requests

- Keep each pull request to one topic and describe what changed and how you tested it; screenshots
  help for UI changes.
- Never include `.env` files, API keys, database dumps, or media you do not have the right to share.
- By contributing you agree that your work is licensed under the
  [GNU AGPL v3.0](LICENSE), the same licence as the project.
