# Headless preview checks

These scripts run the real editor code (`editor/*.ts`) in headless Chromium, with a stand-in for
Orca's frame API: an in-memory document session, a worker that answers `worktrees.list` and
`worktree.open` with two demo rows and `git.projects`/`git.history` with the history of a demo
repository, and recorded `openExternal` and `saveAs` calls. `drive.mjs` builds that repository with
[demo-repo.ts](demo-repo.ts) (fixed names and dates) and reads it with the worker's own
`worker/git.ts`; it needs `git` and Node 22.18 or later. They are not
part of the plugin. They need no package install if TypeScript and `playwright-core` (with its
Chromium headless shell) already exist on the machine.

```sh
OUT=$(mktemp -d)
node tools/preview/build.mjs "$PWD" "$OUT" /path/to/node_modules/typescript
node tools/preview/drive.mjs "$OUT" "$PWD" /path/to/node_modules/playwright-core "$OUT/shots"
```

The driver opens the shipped example board and checks 49 behaviours plus the absence of page
errors: arrows on selection, link preview, snap and highlight, cancel by blank drop or Esc,
blocks/reference lines, lines following a moved card, note create/edit/discard, pin, create and
pin, focus from the pinned list, unpin, the three backgrounds, the worktree picker, Open, PR link
validation and opening, export without workspace ids, reopening the saved text, opening an exported
copy (cards need rebind), the picker without worker access, an agent writing the open board, and
the Git history panel: opening it, 10 commits extended to 100 with dots, coats and markings
unchanged, reloading with the same coats, a paw highlighting its path and latest commit, the three
backgrounds, and the panel without worker access.

What this does not prove: Orca's real frame, its approval prompt, its real `workspace.list`,
`project.list` and `workspace.open`, `git` run from Orca's worker process, the save dialog, or how
Orca's tab saves and restores the file.
