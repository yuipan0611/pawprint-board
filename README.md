# Pawprint Board

A local-first worktree canvas for Orca, with sticky notes, dependency arrows, and an experimental cat-paw design for Git history.

Keep worktrees, notes, and blockers in one place. Save a board locally while you work, then share a copy when it is ready.

**Development preview.** This repository currently contains the Orca editor entry point, a board model, a working file-session scaffold, and the design documents. The editor currently displays the board as JSON. The interactive canvas is in development.

## Install the development preview

Requires Orca Desktop 1.4.248 or later.

```sh
orca plugin install yuipan0611/pawprint-board@main
```

Review the access shown by Orca and follow its approval instructions. Once enabled, create a **Pawprint Board** file in Orca or open a copy of `fixtures/empty.worktree-board.json`.

## Develop locally

```sh
orca plugin check .
orca plugin test .
orca plugin dev watch .
```

Orca loads the TypeScript editor directly.

## Design preview

![Concept: linking a pinned note to a worktree](docs/design/pawprint-board/worktree-board-connect-and-pin.png)

The concept shows a selected note, its four connection handles, and the pinned notes list. See [design notes and cat-paw studies](docs/design/pawprint-board/README.md) for the visual direction.

## Project documentation

- [Product requirements and acceptance criteria](docs/specs/pawprint-board.md)
- [Local storage and file sharing decisions](docs/discussions/2026-12-08-storage-and-sharing.md)
- [Git Control reference notes](docs/research/git-control-reference.md)
- [Orca community publishing guide](https://api.onorca.dev/plugins/add)

[MIT License](LICENSE)
