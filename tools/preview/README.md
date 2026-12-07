# Headless preview checks

These scripts run the real editor code (`editor/*.ts`) in headless Chromium, with a stand-in for
Orca's frame API: an in-memory document session, a worker that answers `worktrees.list` and
`worktree.open` with two demo rows, and recorded `openExternal` and `saveAs` calls. They are not
part of the plugin. They need no package install if TypeScript and `playwright-core` (with its
Chromium headless shell) already exist on the machine.

```sh
OUT=$(mktemp -d)
node tools/preview/build.mjs "$PWD" "$OUT" /path/to/node_modules/typescript
node tools/preview/drive.mjs "$OUT" "$PWD" /path/to/node_modules/playwright-core "$OUT/shots"
```

The driver opens the shipped example board and checks 28 behaviours plus the absence of page
errors: arrows on selection, link preview, snap and highlight, cancel by blank drop or Esc,
blocks/reference lines, lines following a moved card, note create/edit/discard, pin, create and
pin, focus from the pinned list, unpin, the three backgrounds, the worktree picker, Open, PR link
validation and opening, export without workspace ids, reopening the saved text, opening an exported
copy (cards need rebind), and the picker without worker access.

What this does not prove: Orca's real frame, its approval prompt, its real `workspace.list` and
`workspace.open`, the save dialog, or how Orca's tab saves and restores the file.
