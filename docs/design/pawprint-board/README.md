# Pawprint Board design notes

The canvas takes cues from Knovum's spacing, compact toolbar, and connection handles that appear when you select a card. A pinned note remains on the canvas and gets a shortcut in the sidebar. The background choices are white, warm paper, and dark.

The following images are illustrative ImageGen concepts.

- [Combined canvas with cat-paw Git history, linked sticky notes, and pinning](combined-canvas-concept.png)
- [Connection handles and pinned notes](worktree-board-connect-and-pin.png)
- [Six natural coats and a branch reuse example](git-graph-cat-paw-palette-preview.png)
- [Straight and gently curved arms side by side](git-graph-cat-paws-straight-vs-curve.png)

The Git study uses straight arms of a consistent width, rounded paw pads, and soft colored-pencil outlines. A paw marks the branch tip. Selecting it highlights that path and shows its latest commit.

The combined view keeps the Git history beside the board. Git parent links stay inside the history view. The board keeps its own dependency and reference links between worktree cards and sticky notes.

Branch paths can reuse six natural coats. Names, markings, and selection help readers track dense graphs. As a path grows, the renderer can add new markings of the same scale, choosing them from a fixed set with a deterministic per-path sequence.

[Palette and rendering rules](git-graph-cat-paw-palette.md) · [Product requirements](../../specs/pawprint-board.md)

設計工具列和操作元件時，請依照[四語元件與操作提示規格](../../specs/component-localization.md)。其中收錄 Git 工具列六個操作的四語設計草案。目前 Git 面板已支援重新整理本機歷史，完整工具列仍待實作。
