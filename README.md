<h1 align="center">Pawprint Board</h1>

<p align="center">
  <kbd>English ✓</kbd> ·
  <a href="docs/intro/zh-tw.md"><kbd>繁體中文</kbd></a> ·
  <a href="docs/intro/zh-cn.md"><kbd>简体中文</kbd></a> ·
  <a href="docs/intro/ja.md"><kbd>日本語</kbd></a>
</p>

Pawprint Board is a community plugin for **Orca Desktop**. When a change depends on work in another Git worktree, put both worktrees on the canvas, draw an arrow from the blocker to the work it holds up, and pin a note explaining why. The board stays in a local `.worktree-board.json` file you can share with your team.

[Install from the marketplace](#install-from-the-marketplace) · [Orca marketplace status](https://orca.dev/plugins/yuipan0611/pawprint-board) · [Source code](https://github.com/yuipan0611/pawprint-board)

Contact [@yuipan0611](https://github.com/yuipan0611) through GitHub Issues. [Report a bug](https://github.com/yuipan0611/pawprint-board/issues/new?template=bug-report.yml) · [Ask a question or suggest a change](https://github.com/yuipan0611/pawprint-board/issues/new?template=feedback.yml)

## Demo

The checkout redesign is waiting for an API rate-limit fix. Watch the red **blocks** arrow stay attached as the worktree card moves. Select “Add rate-limit budget” in the **Git** panel to see the two files the commit changed.

![The rate-limit worktree card moves with its dependency arrow attached, then the Git panel shows the commit and its changed files.](docs/screenshots/worktree-demo.gif)

Recorded in Chromium with the plugin editor, a simulated Orca host, and example data. [Still image in Orca Desktop](docs/screenshots/orca-example-board.png) · [Try the example in Orca](#try-it)

## Install from the marketplace

Requires Orca Desktop 1.4.276 or later.

```sh
orca plugin install yuipan0611.pawprint-board
```

Orca shows the access the plugin asks for before anything runs:

| Access | Why |
| --- | --- |
| Custom editor for `.worktree-board.json` | Draws the board. It sees only the board file it opens. |
| A plugin worker with **workspace read** | Lists your Git worktrees for the worktree picker (`workspace.list`) and your projects for the Git history panel (`project.list`). The worker reads each project's history with a read-only `git log`, and a picked commit's changed files with `git diff-tree`, on this computer. |
| **Workspace write** | Shows a worktree when you press **Open** on its card (`workspace.open`). |
| MCP server `pawprint` | Offers [PawMCP](#memos-from-the-command-line-and-mcp-preview) to the agents Orca starts. It writes only the boards in your allow list. |
| Agent launch hook | When Orca starts Codex in a terminal on this computer, adds PawMCP with this plugin folder's full path (`-c mcp_servers.pawprint.*`), because Orca starts plugin servers from the workspace folder, where `cli/pawmcp.ts` isn't. Other agents, SSH and WSL workspaces, command lines with shell syntax, and launches that already set `pawprint`, on the command line or in Codex's own `config.toml` (yours or the workspace's; only the server name is read), stay as they are ([worker/pawmcp-launch.ts](worker/pawmcp-launch.ts)). |

Orca's workspace-write permission also covers renaming workspaces, hiding projects and running built-in commands. Pawprint Board calls only `workspace.list`, `project.list` and `workspace.open`, and runs Git in the selected project. Opening the panel reads history. Clicking Fetch contacts its remotes, Pull can update files, and Push sends commits to the tracked remote branch ([worker/main.ts](worker/main.ts), [worker/git.ts](worker/git.ts)). Paths stay in the worker; the board sees project names, branch names and commits. Approve the permissions in Orca to install this preview. Once the editor is enabled, example cards and manually added cards are available whenever the worktree picker is unavailable.

## Try it

1. Open the **+** menu in Orca's tab bar (or the command palette) and choose **Pawprint Board (example)**. The board opens with two example worktree cards, a pinned note and two lines.
2. Click the yellow note. Four arrows appear around it. Drag the bottom arrow onto a card. The target highlights and the line snaps to it. Release to create a **blocks** line.
3. Choose **Card box** and drag a frame around the cards you want to group. Drag the title to move the group together. Its lines follow.
4. Double-click empty canvas, type a note and press **Esc**. The note is saved in the file.
5. Click a row under **Pinned notes** to jump back to that note.
6. Switch the background between white, warm paper and dark in the toolbar.
7. Save the tab with ⌘S, close it, and reopen the file. Everything is still there.

Choose **Pawprint Board** in the **+** menu for an empty board.

![Pawprint Board example board on warm paper, with a pinned note selected and its four link arrows showing](docs/screenshots/headless-preview-paper.png)

*Headless Chromium preview of the shipped example board, run with a stand-in Orca host ([tools/preview](tools/preview/README.md)). The cards contain example data.*

## Using the board

Choose **Sticky note** to write one idea or **Card box** to drag a frame around a group. Move a card’s center into or out of a box to change its group. Drag the title to move the group together. **Ungroup** keeps the cards in place. [Open the example board](fixtures/card-boxes.worktree-board.json)

| To | Do this |
| --- | --- |
| Pan | Drag empty canvas, or scroll |
| Zoom | Pinch, ⌘/Ctrl + scroll, **−**/**+** (or the `-` and `=` keys); **Fit** or `0` to fit everything |
| Add a note | Double-click empty canvas, or **Sticky note** in the toolbar |
| Show or resize a side panel | Choose **Show Git tree** on the left or **Show pins** on the right. Drag its divider, or focus the divider and use the arrow keys. Reopening a panel restores its width during this session. |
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

### Git history

**Git** in the toolbar opens the history panel on the left. Pick a project at the top; Auto shows the current branch and its upstream, newest commit first, as cat paws:

- Each line of history is a straight cat arm with a paw at its tip. Branch labels sit on the row of the commit they point to, including commits partway down an arm.
- Each path keeps one of six coats (ginger tabby, gray tabby, black, white, tuxedo, calico), chosen from the repository and the full branch name. Neighbouring arms never get the same or a look-alike coat; with more than six branches, coats repeat on arms that are further apart.
- Labels on the right use a target for the checkout, a branch for other local branches, a cloud for remote-tracking branches and a tag for tags. Where refs meet, the first label shows its name. Hover or focus the other symbols for their full names. Remote labels show the last fetched state.
- White dots are commits. Gray lines join a merge to its other parent and a finished branch to the commit it started from.
- Click a paw or an arm to highlight its path and see the latest commit. Click a branch label, commit message or dot to inspect its commit. The card below the graph shows the message and its body, short hash, author, time, the branches and tags at that commit, and the files it changed (a merge lists what it brought into the line it was merged into). Click again or **×** to clear it.
- With six or more columns the graph is drawn flat: no grain or pencil wobble and smaller dots. Coats and markings stay the same.
- **Load earlier commits** adds the next 50. What is already drawn stays exactly where it was, markings included. If branch tips or tags change between pages, the panel asks you to reload. **↻** reloads the number of commits already shown, or up to 50 if fewer were shown, and keeps every coat.

Use the branch picker to view all branches or a specific branch. Locate scrolls to the current commit. Fetch downloads remote commits, Pull fast-forwards a clean current branch, and Push sends its commits to its tracked remote branch. Refresh rereads local history. The target beside the project picker identifies the current branch and its upstream, even when viewing another branch. Hover or focus a control for help in Orca’s interface language (English, Traditional Chinese, Simplified Chinese or Japanese).

Projects on this computer use their configured Git remotes and credentials. Git history stays outside the board file.

![Git history panel beside the example board: cat-paw branches with fix/api-rate-limits highlighted and its latest commit's message and changed files shown](docs/screenshots/headless-preview-git.png)

*Headless Chromium preview with a stand-in Orca host. The history and commit details come from a generated demo repository read by the worker's own Git code.*

### Coat review

Six cat-paw coats, drawn with the panel's own code, are shown at full size on white, warm paper and dark backgrounds. The [full review sheet](docs/screenshots/headless-preview-coat-review.png) also compares half size and the simplified dense view; see the [palette rules](docs/design/pawprint-board/git-graph-cat-paw-palette.md) for the design details.

![Six cat-paw coats on white, warm paper and dark backgrounds at full size](docs/screenshots/coat-review-main-row.png)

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

PawMCP is a local stdio MCP server with the same five operations (`memo_search`, `memo_add`, `memo_append`, `memo_set_text`, `memo_pin`) plus `boards_list`. It writes only the boards you list when you start it. If neither `--allow` nor `--config` is given, PawMCP uses `PAWMCP_CONFIG` as the config path. An explicitly empty value gives an empty allow list. If the variable is unset, PawMCP reads `~/.config/pawprint/pawmcp.json` when present.

```sh
node cli/pawmcp.ts --allow /abs/path/plan.worktree-board.json
# or: node cli/pawmcp.ts --config ~/.config/pawprint/pawmcp.json   with {"boards": ["/abs/path/plan.worktree-board.json"]}
```

The installed plugin lists PawMCP among Orca's MCP servers. In the Orca 1.4.299 test, the Codex terminal received a relative path it could not resolve, and Codex chat did not receive the server configuration ([D09 record](docs/discussions/2026-12-09-d09-installed-plugin-acceptance.md)). The plugin's agent launch hook now gives Codex terminals on this computer the full path (see the access table above); Codex chat and other agents still don't get it. To configure PawMCP directly, give your agent an absolute path to `cli/pawmcp.ts` in a maintained checkout and specify the boards it may use.

## Verification

| What | How | Result |
| --- | --- | --- |
| Manifest, editor imports | `orca plugin validate .`, `orca plugin check .` | Pass |
| Plugin test suite | `orca plugin test .` covers the board, Git history, document merging, launch hook, CLI and PawMCP | 93 passed on macOS with Orca 1.4.306 and Node 24 |
| Browser interactions | [Headless Chromium preview](tools/preview/README.md) with a simulated Orca host. Checks include dragging, pins, conflicts, Git history and the [coat review sheet](#coat-review). | 76 passed |
| CLI and PawMCP | `node --test test/cli.test.ts test/pawmcp.test.ts` runs CLI processes and a stdio MCP session on copies of the example board. These tests are included in the plugin suite above. | 22 passed on macOS with Node 24 |
| Inside the Orca desktop app | `orca plugin dev load` from a clean clone, real drags and typing through `orca computer`, CLI writes from another process: agent appends while a note moves, undo after an agent write, an agent rewriting the note being edited, writes racing Orca's save ([record](docs/discussions/2026-12-08-d02-d08-orca-desktop-acceptance.md)) | Pass (macOS, Orca 1.4.299). The rewrite case failed before the fix in this branch |
| Installed plugin with its MCP server | `orca plugin update` from `main`, `orca mcp list`, PawMCP started from the install folder (allow list, append, refusal), the installed editor reopening the board, Codex agents launched by Orca ([record](docs/discussions/2026-12-09-d09-installed-plugin-acceptance.md)) | **Partial** (macOS, Orca 1.4.299). The installed server worked when started manually, and the editor showed the result after reopening. With manifest configuration alone, the terminal received an unresolved path and chat received no server configuration. When Codex was configured directly, the terminal and chat both updated the board, and the open canvas showed the edit ([follow-up](docs/discussions/2026-12-09-d09-installed-plugin-acceptance.md#同日複驗-codex-直接設定)) |
| Agent launch hook inside Orca | `orca plugin dev load` from a clean clone; `orca plugin dev hook` on a real workspace; a Codex terminal launched by Orca with no prompt, then `/mcp` ([record](docs/discussions/2026-12-09-d09-installed-plugin-acceptance.md#啟動掛鉤實測)) | Pass for terminal Codex (macOS, Orca 1.4.299, Codex 0.174.0): Codex started `cli/pawmcp.ts` from the plugin folder and listed `pawprint: connected (6 tools)`. Found and fixed: the hook overrode a `pawprint` server already in the owner's Codex config; it now leaves such launches alone |
| Git history panel inside Orca | `orca plugin dev load` from a clean clone. `orca plugin dev request` ran `git.projects` and `git.history` in Orca's own worker process against the local projects (real `project.list`, paging, no paths or emails in the answers). `orca plugin shot --editor` captured the panel in Orca's frame drawing a real repository's history; `git.commit` also ran there on a real commit (changed files, no paths or emails; a short hash refused). `orca plugin shot --editor --act` then clicked inside Orca's frame: **Git** in the toolbar, a commit's message and a paw, each showing its card with the changed files read by the worker | Pass (macOS, Orca 1.4.299). Found and fixed: a calico arm beside a white one read as the same cat; the card hid a picked paw near the bottom of the panel |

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
| `editor/gitgraph.ts` | Git history layout: columns, paths, coats and markings, as pure functions |
| `editor/gitpanel.ts` | The Git history panel and its SVG drawing (`graphMarkup`) |
| `editor/sync.ts` | Document session with Orca, merging by item id |
| `worker/main.ts`, `worker/git.ts` | Lists and opens worktrees, lists local Git projects, reads Git history and changed files, and handles explicit Fetch, fast-forward Pull, and Push actions |
| `cli/` | `pawprint` CLI, PawMCP stdio server, and their shared board write layer |
| `test/` | Node tests for the CLI and PawMCP (`node --test test/*.test.ts`) |
| `fixtures/` | Empty and example board templates |

## Not in this preview

- Pull stops at diverged history or uncommitted changes. Push runs only when Git’s configured push destination matches the tracked remote branch shown in the toolbar. Commit details list changed files.
- No GitHub or CI sync for PRs, no cloud sync, no multi-user editing.
- Note resizing and multi-select.

## Design gallery

![Design concept showing cat-paw Git branches, two worktrees, a selected sticky note with four arrows, and a pinned-notes sidebar](docs/design/pawprint-board/combined-canvas-concept.png)

*Original design study for displaying Git history beside the worktree canvas. See the [implemented Git history panel](#git-history).*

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
- [Publishing and updating Pawprint Board on the Orca marketplace (繁體中文)](docs/specs/orca-marketplace.md)
- [Orca community publishing guide](https://orca.dev/plugins/add)

[MIT License](LICENSE)

The Git toolbar uses Microsoft’s Visual Studio Code Codicons under CC BY 4.0. Pawprint embeds the original SVG paths and sets their color and size to fit the toolbar. [Codicons source](https://github.com/microsoft/vscode-codicons/tree/eb2a45d37abba1cbfc55408f76d8936a8c40a76e/src/icons) · [CC BY 4.0 license](https://creativecommons.org/licenses/by/4.0/)
