# Headless preview checks

These scripts run the real editor code (`editor/*.ts`) in headless Chromium, with a stand-in for
Orca's frame API: an in-memory document session, a worker that answers `worktrees.list` and
`worktree.open` with two demo rows and `git.projects`/`git.history`/`git.commit` with the history and
commit details of a demo repository, and recorded `openExternal` and `saveAs` calls. `drive.mjs` builds that repository with
[demo-repo.ts](demo-repo.ts) (fixed names and dates, real file changes) and reads it with the
worker's own `worker/git.ts`; it needs `git` and Node 22.18 or later. They are not
part of the plugin. They need no package install if TypeScript and `playwright-core` (with its
Chromium headless shell) already exist on the machine.

```sh
OUT=$(mktemp -d)
node tools/preview/build.mjs "$PWD" "$OUT" /path/to/node_modules/typescript
node tools/preview/drive.mjs "$OUT" "$PWD" /path/to/node_modules/playwright-core "$OUT/shots"
```

卡片盒的互動檢查涵蓋四語工具列、框選分組、整盒搬移、便利貼進出框、解散、匯出與重開。測試使用隨附的公開範例。

The driver opens the shipped example board and checks editor behaviour and browser errors: arrows on selection, link preview, snap and highlight, cancel by blank drop or Esc,
blocks/reference lines, lines following a moved card, note create/edit/discard, pin, create and
pin, focus from the pinned list, unpin, the three backgrounds, the worktree picker, Open, PR link
validation and opening, export without workspace ids, reopening the saved text, opening an exported
copy (cards need rebind), the picker without worker access, an agent writing the open board, and
the Git history panel: opening it, 10 commits extended to 100 with dots, coats and markings
unchanged, reloading with the same coats, a paw highlighting its path and latest commit, a commit picked by
its message or dot with its body and changed files (a merge too), a picked commit kept in view
above the card, each commit read once, the three
backgrounds, the panel without worker access, and the coat review sheet. It also uses fixtures to
check clicking a commit after a pending merge lane, recovering from a branch move between pages,
and retaining all 550 loaded rows and the selected commit on reload.

`coat-review.html` (built from [coat-review.ts](coat-review.ts)) draws six paths with every
look-alike coat pair side by side, on white, warm paper and dark, at 100% and 50%, detailed and
dense, with the panel's own `graphMarkup`. The driver saves it as `18-coat-review.png`.

What this does not prove: Orca's real frame, its approval prompt, its real `workspace.list`,
`project.list` and `workspace.open`, `git` run from Orca's worker process, the save dialog, or how
Orca's tab saves and restores the file.
