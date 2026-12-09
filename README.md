# Pawprint Board

A local-first worktree canvas for Orca: worktree cards, sticky notes, blocking lines and pinned notes on one zoomable board.

Keep worktrees, notes and blockers in one place. The board is a plain `.worktree-board.json` file: it saves with your workspace, works offline, and can be shared as a file.

**Development preview.** The canvas editor works and is covered by automated and headless browser checks. Editing a board while an agent writes it has been tested inside the Orca desktop app (1.4.299); see [Verification](#verification).

![Design concept showing cat-paw Git branches, two worktrees, a selected sticky note with four arrows, and a pinned-notes sidebar](docs/design/pawprint-board/combined-canvas-concept.png)

*Design concept showing how the planned cat-paw Git view could sit beside the worktree canvas. See the [working preview](#try-it) and the [design gallery](#design-gallery).*

## Install the development preview

Requires Orca Desktop 1.4.248 or later.

```sh
orca plugin install yuipan0611/pawprint-board@main
```

Orca shows the access the plugin asks for before anything runs:

| Access | Why |
| --- | --- |
| Custom editor for `.worktree-board.json` | Draws the board. It sees only the board file it opens. |
| A plugin worker with **workspace read** | Lists your Git worktrees for the worktree picker (`workspace.list`). |
| **Workspace write** | Shows a worktree when you press **Open** on its card (`workspace.open`). |

Orca's workspace-write permission also covers renaming workspaces, hiding projects and running built-in commands. Pawprint Board calls only `workspace.list` and `workspace.open` ([worker/main.ts](worker/main.ts)). Approve the permissions in Orca to install this preview. Once the editor is enabled, example cards and manually added cards are available whenever the worktree picker is unavailable.

## Try it

1. Open the **+** menu in Orca's tab bar (or the command palette) and choose **Pawprint Board (example)**. The board opens with two example worktree cards, a pinned note and two lines.
2. Click the yellow note. Four arrows appear around it. Drag the bottom arrow onto a card. The target highlights and the line snaps to it. Release to create a **blocks** line.
3. Drag a card. Its lines follow.
4. Double-click empty canvas, type a note and press **Esc**. The note is saved in the file.
5. Click a row under **Pinned notes** to jump back to that note.
6. Switch the background between white, warm paper and dark in the toolbar.
7. Save the tab with ⌘S, close it, and reopen the file. Everything is still there.

Choose **Pawprint Board** in the **+** menu for an empty board.

![Pawprint Board example board on warm paper, with a pinned note selected and its four link arrows showing](docs/screenshots/headless-preview-paper.png)

*Headless Chromium preview of the shipped example board, run with a stand-in Orca host ([tools/preview](tools/preview/README.md)). The cards contain example data.*

## Using the board

| To | Do this |
| --- | --- |
| Pan | Drag empty canvas, or scroll |
| Zoom | Pinch, ⌘/Ctrl + scroll, **−**/**+** (or the `-` and `=` keys); **Fit** or `0` to fit everything |
| Add a note | Double-click empty canvas, or **Note** in the toolbar |
| Add a pinned note | **Note + pin** |
| Edit a note | Double-click it, or select it and press Enter. **Esc** or clicking away saves; a note left empty is discarded |
| Pin or unpin | The pin on the note, **Pin**/**Unpin** above a selected note, or **×** in the pinned list. Pinning never moves the note |
| Link two items | Select one, drag one of its four arrows onto another. Drop on empty canvas or press **Esc** to cancel |
| Change a line | Click it or its label. **Blocks** draws a solid arrow from the blocking item to the item waiting on it. **Reference** draws a dashed line. |
| Delete | Select and press ⌫, or **Delete** above the selection |
| Undo / redo | ⌘Z / ⇧⌘Z |

### Worktree cards

**Worktree** in the toolbar lists the Git worktrees Orca knows (needs the workspace access above). Pick one to add a card with its name, branch and project. **Open** on a selected card shows that worktree in Orca.

Without that access, add a card by hand with a name and branch. It is marked **Not linked**. Example cards are marked **Example**. **Rebind** points any card at one of your worktrees and keeps its lines and PR link.

### Pull request links

Select a card, choose **Add PR**, and paste an existing GitHub pull request URL (`https://github.com/owner/repo/pull/123`). The card shows **PR #123**. Clicking it opens the link through Orca, which asks before opening a new site. Nothing is fetched from GitHub.

### Saving and sharing

The board file is the board. Orca saves it like any other file, so you can commit it to a shared repository, and an agent or a `git pull` that changes it while you edit is merged field by field: if you moved a note and an agent appended to it, both changes stay. If you were typing in a note that someone else rewrote, the file keeps their text and a panel shows both versions so you can keep either one. Undo only takes back your own edits, so it never removes what an agent wrote.

**Export…** saves a copy through Orca's save dialog. The copy keeps every card, note, line, pin, PR link and the background. It leaves out Orca workspace ids, which only mean something on your machine. Whoever opens the copy sees those cards marked **Needs rebind** and can rebind them to their own worktrees. The same applies when someone opens your board file on another machine. There is no cloud sync.

Board files are versioned (`"format": "pawprint-board", "version": 1`). A file from a newer version opens with a warning.

## Memos from the command line and MCP (preview)

Agents can add and update memos on a board file without opening Orca. Both front ends follow the [memo operation contract](docs/specs/pawprint-memo-operations.md) and share one write layer, so a board file is never half-written. A board open in Orca picks up their writes and merges them with your edits; see [Saving and sharing](#saving-and-sharing) and the [desktop test record](docs/discussions/2026-12-08-d02-d08-orca-desktop-acceptance.md).

Requires Node 22.18 or later (it runs the TypeScript sources directly).

```sh
node cli/pawprint.ts search   --board plan.worktree-board.json --query 'handoff' --json
node cli/pawprint.ts append   --board plan.worktree-board.json --id note-1 --text 'API tests passed' --json
node cli/pawprint.ts set-text --board plan.worktree-board.json --id note-1 --text 'new text' --expect-version <textVersion> --json
node cli/pawprint.ts add      --board plan.worktree-board.json --text 'Deploy checklist' --pin --json
node cli/pawprint.ts pin      --board plan.worktree-board.json --id note-1 --off --json
```

PawMCP is a local stdio MCP server with the same five operations (`memo_search`, `memo_add`, `memo_append`, `memo_set_text`, `memo_pin`) plus `boards_list`. It writes only the boards you list when you start it:

```sh
node cli/pawmcp.ts --allow /abs/path/plan.worktree-board.json
# or: node cli/pawmcp.ts --config ~/.config/pawprint/pawmcp.json   with {"boards": ["/abs/path/plan.worktree-board.json"]}
```

## Verification

| What | How | Result |
| --- | --- | --- |
| Manifest, editor imports | `orca plugin validate .`, `orca plugin check .` | Pass |
| Board model, geometry, worker, document sync | `orca plugin test .`: 39 tests (parse/serialize, persistence through Orca's mock editor host, field-level merge with an outside write, text conflicts, undo that keeps outside edits, pin and focus maths, link snapping, lines following a moved card, export without workspace ids, worker listing and opening) | Pass |
| Interaction in a browser | [tools/preview](tools/preview/README.md): the real editor code in headless Chromium with a stand-in Orca host, 41 checks | Pass |
| CLI and PawMCP | `node --test test/cli.test.ts test/pawmcp.test.ts`: real OS processes and a real stdio MCP session on copies of the example board (concurrent appends, stale-version conflicts, refused formats, a writer killed mid-write, stale locks, writes through a symlink, allow list and symlinks). `orca plugin test .` also runs these 21 | Pass (Linux, Node 22; macOS, Orca 1.4.299, Node 24) |
| Inside the Orca desktop app | `orca plugin dev load` from a clean clone, real drags and typing through `orca computer`, CLI writes from another process: agent appends while a note moves, undo after an agent write, an agent rewriting the note being edited, writes racing Orca's save ([record](docs/discussions/2026-12-08-d02-d08-orca-desktop-acceptance.md)) | Pass (macOS, Orca 1.4.299). The rewrite case failed before the fix in this branch |
| Installed plugin with its MCP server | `orca plugin install`, an agent in Orca calling PawMCP | **Not run yet** |

Not yet verified inside Orca: the approval prompt, real `workspace.list`/`workspace.open` results, the save dialog, ⌘S and reopening in a real tab, and pointer feel in Orca's frame.

<details>
<summary>More preview captures (headless Chromium, stand-in host, example data)</summary>

![Dragging a link from a note onto a worktree card, with the target highlighted](docs/screenshots/headless-preview-connect.png)

![The example board on the dark background](docs/screenshots/headless-preview-dark.png)

</details>

## Develop locally

```sh
orca plugin check .
orca plugin test .
orca plugin dev watch .
```

Orca loads the TypeScript editor and worker directly; there is no build step or package install.

| Path | What it is |
| --- | --- |
| `editor/model.ts` | Board format and every edit, as pure functions |
| `editor/geometry.ts` | Camera, link arrows, snapping and line paths |
| `editor/app.ts`, `editor/styles.ts` | The canvas UI |
| `editor/sync.ts` | Document session with Orca, merging by item id |
| `worker/main.ts` | Lists and opens worktrees; nothing else |
| `cli/` | `pawprint` CLI, PawMCP stdio server, and their shared board write layer |
| `test/` | Node tests for the CLI and PawMCP (`node --test test/*.test.ts`) |
| `fixtures/` | Empty and example board templates |

## Not in this preview

- The cat-paw Git history view ([design notes](docs/design/pawprint-board/README.md)) is the next increment.
- No GitHub or CI sync for PRs, no cloud sync, no multi-user editing.
- Note resizing and multi-select.

## Design gallery

### Sticky notes, links, and pinning

![Concept showing a sticky note with four outward arrows, a pin, and a pinned shortcut beside the board](docs/design/pawprint-board/worktree-board-connect-and-pin.png)

*Interaction study for starting a link from any side of a selected note and jumping back to that same note from the pinned list.*

### Cat-paw branches

![Cat-paw Git graph study showing six natural coat patterns and how they are reused across eight branches](docs/design/pawprint-board/git-graph-cat-paw-palette-preview.png)

*Git history study. The branch tips use natural cat coats and soft colored-pencil outlines. Commit markers and branch names stay visible as colors repeat.*

[Straight-arm comparison and palette rules](docs/design/pawprint-board/README.md)

## Project documentation

- [Product requirements and acceptance criteria](docs/specs/pawprint-board.md)
- [Local storage and file sharing decisions](docs/discussions/2026-12-08-storage-and-sharing.md)
- [Git Control reference notes](docs/research/git-control-reference.md)
- [Orca community publishing guide](https://api.onorca.dev/plugins/add)

[MIT License](LICENSE)
